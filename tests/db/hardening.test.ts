// Hardening checks against local Supabase (migration 0003 and supabase/config.jsonc).
// Needs: `npx supabase start` and `npx supabase db reset`.
import { describe, expect, it } from "vitest";
import { anonClient, serviceClient, signedInClient } from "./env";
import { SEED_USERS } from "../fixtures/seed";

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
