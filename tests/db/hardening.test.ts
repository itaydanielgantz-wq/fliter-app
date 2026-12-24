// Hardening checks against local Supabase (migration 0003 and supabase/config.jsonc).
// Needs: `npx supabase start` and `npx supabase db reset`.
import { describe, expect, it } from "vitest";
import { anonClient, serviceClient, signedInClient } from "./env";
import { PRIVATE_BUCKET, SEED_LEASES, SEED_USERS } from "../fixtures/seed";

describe("auth", () => {
  it("nobody can sign up with the anon key (staff users are created by an admin)", async () => {
    const email = `signup-probe-${Date.now()}@fliter.test`;
    const { data, error } = await anonClient().auth.signUp({ email, password: "probe-password-123" });
    expect(error).not.toBeNull();
    expect(data.user).toBeNull();
  });

  it("an existing user can still ask for a sign-in code (shouldCreateUser: false)", async () => {
    const { error } = await anonClient().auth.signInWithOtp({
      email: SEED_USERS.li.email,
      options: { shouldCreateUser: false },
    });
    expect(error).toBeNull();
  });
});

describe("claim_tenant_submission (the tenant link's 5-per-hour limit)", () => {
  it("lets exactly 5 of 8 parallel submissions for one link through", async () => {
    const svc = serviceClient();
    const token = `rate-probe-${Date.now()}-${Math.random().toString(36).slice(2)}`;
    try {
      const results = await Promise.all(
        Array.from({ length: 8 }, () => svc.rpc("claim_tenant_submission", { p_token: token, p_limit: 5 })),
      );
      for (const r of results) expect(r.error).toBeNull();
      const allowed = results.filter((r) => typeof r.data === "string");
      expect(allowed).toHaveLength(5);
      expect(results.filter((r) => r.data === null)).toHaveLength(3);
      const { count } = await svc.from("tenant_submissions").select("id", { count: "exact", head: true }).eq("token", token);
      expect(count).toBe(5);
    } finally {
      await svc.from("tenant_submissions").delete().eq("token", token);
    }
  });

  it("can't be called by anon or a signed-in user (service role only)", async () => {
    const anon = await anonClient().rpc("claim_tenant_submission", { p_token: "x", p_limit: 5 });
    expect(anon.error).not.toBeNull();
    const li = await signedInClient(SEED_USERS.li.email, SEED_USERS.li.password);
    const signedIn = await li.rpc("claim_tenant_submission", { p_token: "x", p_limit: 5 });
    expect(signedIn.error).not.toBeNull();
  });
});

describe("lease documents and the private bucket", () => {
  it("one storage path belongs to at most one lease document", async () => {
    const svc = serviceClient();
    const path = `contracts/${crypto.randomUUID()}.pdf`;
    try {
      const first = await svc.from("lease_documents").insert({ lease_id: SEED_LEASES.bialikActive.id, path, kind: "contract" });
      expect(first.error).toBeNull();
      const second = await svc.from("lease_documents").insert({ lease_id: SEED_LEASES.dizengoffActive.id, path, kind: "addendum" });
      expect(second.error?.code).toBe("23505");
    } finally {
      await svc.from("lease_documents").delete().eq("path", path);
    }
  });

  it("renew_lease refuses a path another document already uses (and changes nothing)", async () => {
    const svc = serviceClient();
    const li = await signedInClient(SEED_USERS.li.email, SEED_USERS.li.password);
    const path = `contracts/${crypto.randomUUID()}.jpeg`;
    const leaseId = SEED_LEASES.bialikActive.id;
    const { data: before } = await svc.from("leases").select("start_date, end_date, rent, option_months, option_notice_date").eq("id", leaseId).single();
    try {
      await svc.from("lease_documents").insert({ lease_id: leaseId, path, kind: "contract" });
      const { error } = await li.rpc("renew_lease", {
        p_lease_id: leaseId,
        p_document_path: path,
        p_start_date: "2030-01-01",
        p_end_date: "2031-01-01",
        p_rent: 9999,
        p_option_months: null,
        p_option_notice_date: null,
      });
      expect(error?.code).toBe("23505");
      expect(error?.message).toBe("document already used");
      const { data: after } = await svc.from("leases").select("start_date, end_date, rent, option_months, option_notice_date").eq("id", leaseId).single();
      expect(after).toEqual(before);
    } finally {
      await svc.from("lease_documents").delete().eq("path", path);
    }
  });

  it("renew_lease accepts a .jpeg path like the rest of the app", async () => {
    const li = await signedInClient(SEED_USERS.li.email, SEED_USERS.li.password);
    // An unknown lease: past the path check, it stops at "active lease not found" and changes nothing.
    const { error } = await li.rpc("renew_lease", {
      p_lease_id: crypto.randomUUID(),
      p_document_path: `contracts/${crypto.randomUUID()}.jpeg`,
      p_start_date: null,
      p_end_date: null,
      p_rent: null,
      p_option_months: null,
      p_option_notice_date: null,
    });
    expect(error?.message).toBe("active lease not found");
  });

  it("the private bucket refuses files that are not PDFs or photos", async () => {
    const path = `probe/${crypto.randomUUID()}.txt`;
    const { error } = await serviceClient()
      .storage.from(PRIVATE_BUCKET)
      .upload(path, new Blob(["x"], { type: "text/plain" }), { contentType: "text/plain" });
    if (!error) await serviceClient().storage.from(PRIVATE_BUCKET).remove([path]);
    expect(error).not.toBeNull();
  });

  it("the private bucket refuses a file over 20 MB", async () => {
    const path = `probe/${crypto.randomUUID()}.pdf`;
    const big = new Uint8Array(20 * 1024 * 1024 + 1024);
    const { error } = await serviceClient().storage.from(PRIVATE_BUCKET).upload(path, big, { contentType: "application/pdf" });
    if (!error) await serviceClient().storage.from(PRIVATE_BUCKET).remove([path]);
    expect(error).not.toBeNull();
  });

  it("the private bucket takes a PDF and a HEIC photo", async () => {
    const svc = serviceClient();
    const paths = [`probe/${crypto.randomUUID()}.pdf`, `probe/${crypto.randomUUID()}.heic`];
    try {
      const a = await svc.storage.from(PRIVATE_BUCKET).upload(paths[0], new TextEncoder().encode("%PDF-1.4"), { contentType: "application/pdf" });
      const b = await svc.storage.from(PRIVATE_BUCKET).upload(paths[1], new Uint8Array(16), { contentType: "image/heic" });
      expect(a.error).toBeNull();
      expect(b.error).toBeNull();
    } finally {
      await svc.storage.from(PRIVATE_BUCKET).remove(paths);
    }
  });
});

describe("changing a password", () => {
  it("needs the current password on the server, whatever the screen sends", async () => {
    const svc = serviceClient();
    const email = `password-probe-${Date.now()}@users.fliter.internal`;
    const { data: created, error } = await svc.auth.admin.createUser({ email, password: "first-password-1", email_confirm: true });
    if (error) throw new Error(error.message);
    try {
      const user = await signedInClient(email, "first-password-1");
      const without = await user.auth.updateUser({ password: "taken-over-123" });
      expect(without.error?.code).toBe("current_password_required");
      const wrong = await user.auth.updateUser({ password: "taken-over-123", current_password: "not-the-password" });
      expect(wrong.error).not.toBeNull();
      const short = await user.auth.updateUser({ password: "short-1", current_password: "first-password-1" });
      expect(short.error?.code).toBe("weak_password");
      const right = await user.auth.updateUser({ password: "second-password-2", current_password: "first-password-1" });
      expect(right.error).toBeNull();
    } finally {
      await svc.auth.admin.deleteUser(created.user.id);
    }
  });
});
