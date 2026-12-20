// contract_drafts RLS and the save_approved_contract RPC, against local Supabase.
// Needs: `npx supabase start` and `npx supabase db reset`.
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { anonClient, serviceClient, signedInClient } from "./env";
import { SEED_USERS } from "../fixtures/seed";

const service = serviceClient();
const path = `contracts/dbtest-${randomUUID()}.pdf`;
const fields = {
  address: "בדיקת RPC 1",
  city: "עכו",
  unit: null,
  ownerName: null,
  ownerPhone: null,
  tenants: [{ name: "דייר בדיקה", phone: null, idNumber: null }],
  startDate: "2027-01-01",
  endDate: "2027-12-31",
  rent: 1000,
  optionMonths: null,
  optionNoticeDate: null,
  guarantees: [],
};

beforeAll(async () => {
  const { error } = await service.from("contract_drafts").insert({ path, original_name: "dbtest.pdf", status: "ready" });
  if (error) throw new Error(error.message);
});

afterAll(async () => {
  const { data: doc } = await service.from("lease_documents").select("lease_id").eq("path", path).maybeSingle();
  if (doc) {
    const { data: lease } = await service.from("leases").select("property_id").eq("id", doc.lease_id).single();
    await service.from("leases").delete().eq("id", doc.lease_id);
    if (lease) await service.from("properties").delete().eq("id", lease.property_id);
  }
  await service.from("contract_drafts").delete().eq("path", path);
});

describe("contract_drafts and save_approved_contract", () => {
  it("anon and a non-app user see no drafts", async () => {
    const anon = await anonClient().from("contract_drafts").select("*");
    if (!anon.error) expect(anon.data).toEqual([]);
    const stranger = await signedInClient(SEED_USERS.stranger.email, SEED_USERS.stranger.password);
    const { data, error } = await stranger.from("contract_drafts").select("*");
    expect(error).toBeNull();
    expect(data).toEqual([]);
  });

  it("anon and a non-app user cannot call save_approved_contract", async () => {
    const anon = await anonClient().rpc("save_approved_contract", { p_document_path: path, p_fields: fields });
    expect(anon.error).not.toBeNull();
    const stranger = await signedInClient(SEED_USERS.stranger.email, SEED_USERS.stranger.password);
    const res = await stranger.rpc("save_approved_contract", { p_document_path: path, p_fields: fields });
    expect(res.error).not.toBeNull();
    const { data: draft } = await service.from("contract_drafts").select("status").eq("path", path).single();
    expect(draft!.status).toBe("ready");
  });

  it("Li saves once; a second call on the same draft fails and writes nothing", async () => {
    const li = await signedInClient(SEED_USERS.li.email, SEED_USERS.li.password);
    const { data, error } = await li.rpc("save_approved_contract", { p_document_path: path, p_fields: fields });
    expect(error).toBeNull();
    expect(data).toMatchObject({ propertyId: expect.any(String), leaseId: expect.any(String) });

    const { count: before } = await service.from("properties").select("*", { count: "exact", head: true });
    const again = await li.rpc("save_approved_contract", { p_document_path: path, p_fields: fields });
    expect(again.error).not.toBeNull();
    const { count: after } = await service.from("properties").select("*", { count: "exact", head: true });
    expect(after).toBe(before);

    const { data: lease } = await service.from("leases").select("token, status").eq("id", data.leaseId).single();
    expect(lease!.status).toBe("active");
    expect(lease!.token).toMatch(/^[0-9a-f]{48}$/);
  });
});

// createDraftRows (Task 5 fix): after the browser uploaded the files, one "waiting" draft per file, as Li.
describe("createDraftRows", async () => {
  const { createDraftRows } = await import("@/lib/contracts/drafts-server");
  const { MAX_CONTRACT_BYTES } = await import("@/lib/contracts/drafts");
  const { PRIVATE_BUCKET } = await import("../fixtures/seed");
  const mine: string[] = [];
  const newPath = () => {
    const p = `contracts/${randomUUID()}.pdf`;
    mine.push(p);
    return p;
  };
  const put = async (p: string, bytes: Uint8Array = new TextEncoder().encode("%PDF-1.4\n%%EOF\n")) => {
    const { error } = await service.storage.from(PRIVATE_BUCKET).upload(p, bytes, { contentType: "application/pdf" });
    if (error) throw new Error(error.message);
  };

  afterAll(async () => {
    await service.from("contract_drafts").delete().in("path", mine);
    await service.storage.from(PRIVATE_BUCKET).remove(mine);
  });

  it("adds a waiting draft per uploaded file, in order, and null for a file that is not in the bucket", async () => {
    const li = await signedInClient(SEED_USERS.li.email, SEED_USERS.li.password);
    const a = newPath();
    const missing = newPath();
    const b = newPath();
    await put(a);
    await put(b);
    const res = await createDraftRows(li, [
      { path: a, originalName: "  חוזה א.pdf " },
      { path: missing, originalName: "חסר.pdf" },
      { path: b, originalName: "חוזה ב.pdf" },
    ]);
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.ids[0]).toMatch(/^[0-9a-f-]{36}$/);
    expect(res.ids[1]).toBeNull();
    expect(res.ids[2]).toMatch(/^[0-9a-f-]{36}$/);
    const { data } = await service.from("contract_drafts").select("id, path, original_name, status, extracted").in("path", [a, missing, b]);
    expect(data).toHaveLength(2);
    expect(data!.find((d) => d.path === a)).toMatchObject({ id: res.ids[0], original_name: "חוזה א.pdf", status: "waiting", extracted: null });
    expect(data!.find((d) => d.path === b)).toMatchObject({ id: res.ids[2], status: "waiting" });
  });

  it("refuses paths of the wrong shape, duplicates, an empty list and a non-app user", async () => {
    const li = await signedInClient(SEED_USERS.li.email, SEED_USERS.li.password);
    const ok = newPath();
    await put(ok);
    for (const items of [
      [],
      [{ path: "tickets/x.pdf", originalName: "x" }],
      [{ path: `contracts/${randomUUID()}.exe`, originalName: "x" }],
      [{ path: ok, originalName: 5 }],
      [{ path: ok, originalName: "a" }, { path: ok, originalName: "b" }],
      "not a list",
    ]) {
      expect(await createDraftRows(li, items), JSON.stringify(items)).toEqual({ ok: false });
    }
    const stranger = await signedInClient(SEED_USERS.stranger.email, SEED_USERS.stranger.password);
    const res = await createDraftRows(stranger, [{ path: ok, originalName: "x" }]);
    expect(res).toEqual({ ok: true, ids: [null] });
    const { count } = await service.from("contract_drafts").select("id", { count: "exact", head: true }).eq("path", ok);
    expect(count).toBe(0);
  });

  it("never points a draft at a saved lease document, and leaves that file alone", async () => {
    const { SEED_LEASES } = await import("../fixtures/seed");
    const li = await signedInClient(SEED_USERS.li.email, SEED_USERS.li.password);
    const saved = newPath();
    await put(saved);
    const { data: doc, error } = await service
      .from("lease_documents")
      .insert({ lease_id: SEED_LEASES.bialikActive.id, path: saved, kind: "contract" })
      .select("id")
      .single();
    if (error) throw new Error(error.message);
    try {
      const res = await createDraftRows(li, [{ path: saved, originalName: "חטיפה.pdf" }]);
      expect(res.ok && res.ids).toEqual([null]);
      const { data: still } = await service.storage.from(PRIVATE_BUCKET).exists(saved);
      expect(still).toBe(true);
      const { count } = await service.from("contract_drafts").select("id", { count: "exact", head: true }).eq("path", saved);
      expect(count).toBe(0);
    } finally {
      await service.from("lease_documents").delete().eq("id", doc.id);
    }
  });

  it("a file over 20 MB never gets in: the bucket refuses it (0003), and no draft is made for it", async () => {
    // The bucket's file_size_limit now stops it at upload, before createDraftRows' own size check can see it.
    const li = await signedInClient(SEED_USERS.li.email, SEED_USERS.li.password);
    const big = newPath();
    const { error } = await li.storage
      .from(PRIVATE_BUCKET)
      .upload(big, new Uint8Array(MAX_CONTRACT_BYTES + 1), { contentType: "application/pdf" });
    expect(error).not.toBeNull();
    const res = await createDraftRows(li, [{ path: big, originalName: "גדול.pdf" }]);
    expect(res.ok && res.ids).toEqual([null]);
    const { data } = await service.storage.from(PRIVATE_BUCKET).exists(big);
    expect(data).toBe(false);
  });
});
