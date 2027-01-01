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
  tenants: [{ name: "דייר בדיקה", phone: null }],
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
    const anon = await anonClient().rpc("save_approved_contract", { p_document_path: path, p_fields: fields, p_property_id: null });
    expect(anon.error).not.toBeNull();
    const stranger = await signedInClient(SEED_USERS.stranger.email, SEED_USERS.stranger.password);
    const res = await stranger.rpc("save_approved_contract", { p_document_path: path, p_fields: fields, p_property_id: null });
    expect(res.error).not.toBeNull();
    const { data: draft } = await service.from("contract_drafts").select("status").eq("path", path).single();
    expect(draft!.status).toBe("ready");
  });

  it("Li saves once; a second call on the same draft fails and writes nothing", async () => {
    const li = await signedInClient(SEED_USERS.li.email, SEED_USERS.li.password);
    const { data, error } = await li.rpc("save_approved_contract", { p_document_path: path, p_fields: fields, p_property_id: null });
    expect(error).toBeNull();
    expect(data).toMatchObject({ propertyId: expect.any(String), leaseId: expect.any(String) });

    const { count: before } = await service.from("properties").select("*", { count: "exact", head: true });
    const again = await li.rpc("save_approved_contract", { p_document_path: path, p_fields: fields, p_property_id: null });
    expect(again.error).not.toBeNull();
    const { count: after } = await service.from("properties").select("*", { count: "exact", head: true });
    expect(after).toBe(before);

    const { data: lease } = await service.from("leases").select("token, status").eq("id", data.leaseId).single();
    expect(lease!.status).toBe("active");
    expect(lease!.token).toMatch(/^[0-9a-f]{48}$/);
  });
});

// Every contract belongs to an apartment (0007).
describe("save_approved_contract into an existing apartment", () => {
  const paths: string[] = [];
  const propertyIds: string[] = [];
  const draft = async () => {
    const p = `contracts/dbtest-${randomUUID()}.pdf`;
    paths.push(p);
    const { error } = await service.from("contract_drafts").insert({ path: p, original_name: "dbtest.pdf", status: "ready" });
    if (error) throw new Error(error.message);
    return p;
  };
  const apartment = async (lease?: { end_date: string; rent: number }) => {
    const { data, error } = await service
      .from("properties")
      .insert({ address: "בדיקת דירה 7", city: "עכו", unit: "2", status: lease ? "occupied" : "vacant" })
      .select("id")
      .single();
    if (error) throw new Error(error.message);
    const id = data.id as string;
    propertyIds.push(id);
    if (!lease) return { id, leaseId: null };
    const { data: row, error: leaseError } = await service
      .from("leases")
      .insert({ property_id: id, start_date: "2026-01-01", status: "active", token: randomUUID(), option_months: 6, ...lease })
      .select("id, token")
      .single();
    if (leaseError) throw new Error(leaseError.message);
    await service.from("lease_tenants").insert({ lease_id: row.id, name: "דייר בדיקה", phone: "050-0000001" });
    return { id, leaseId: row.id as string, token: row.token as string };
  };
  const save = async (propertyId: string, over: object = {}) => {
    const li = await signedInClient(SEED_USERS.li.email, SEED_USERS.li.password);
    return li.rpc("save_approved_contract", { p_document_path: await draft(), p_fields: { ...fields, ...over }, p_property_id: propertyId });
  };
  afterAll(async () => {
    await service.from("leases").delete().in("property_id", propertyIds);
    await service.from("properties").delete().in("id", propertyIds);
    await service.from("contract_drafts").delete().in("path", paths);
  });

  it("a vacant apartment gets the lease and becomes occupied; its address stays; a second contract is refused", async () => {
    const { id } = await apartment();
    const { data, error } = await save(id);
    expect(error).toBeNull();
    expect(data.propertyId).toBe(id);
    const { data: p } = await service.from("properties").select("address, status").eq("id", id).single();
    expect(p).toEqual({ address: "בדיקת דירה 7", status: "occupied" });
    const { data: d } = await service.from("contract_drafts").select("status, property_id").eq("path", paths.at(-1)!).single();
    expect(d).toEqual({ status: "approved", property_id: id });

    const again = await save(id);
    expect(again.error?.code).toBe("FL001");
    const { count } = await service.from("leases").select("id", { count: "exact", head: true }).eq("property_id", id);
    expect(count).toBe(1);
    const { data: open } = await service.from("contract_drafts").select("status").eq("path", paths.at(-1)!).single();
    expect(open!.status).toBe("ready");
  });

  it("a lease from the sheet is completed: same lease and link, contract values win, nothing known is lost", async () => {
    const { id, leaseId, token } = await apartment({ end_date: "2027-06-30", rent: 900 });
    const { data, error } = await save(id, {
      tenants: [
        { name: "דייר בדיקה", phone: "050-9999999" },
        { name: "דייר שני", phone: null },
      ],
    });
    expect(error).toBeNull();
    expect(data.leaseId).toBe(leaseId);
    const { data: lease } = await service.from("leases").select("token, end_date, rent, option_months").eq("id", leaseId!).single();
    expect(lease).toEqual({ token, end_date: "2027-12-31", rent: 1000, option_months: 6 });
    const { data: tenants } = await service.from("lease_tenants").select("name, phone").eq("lease_id", leaseId!).order("name");
    expect(tenants).toHaveLength(2);
    expect(tenants).toContainEqual({ name: "דייר בדיקה", phone: "050-0000001" });
  });

  it("a contract that starts after the current lease ends is refused, and that lease is untouched", async () => {
    const { id, leaseId } = await apartment({ end_date: "2026-12-31", rent: 900 });
    const { error } = await save(id);
    expect(error?.code).toBe("FL002");
    const { data: lease } = await service.from("leases").select("end_date, rent").eq("id", leaseId!).single();
    expect(lease).toEqual({ end_date: "2026-12-31", rent: 900 });
  });

  it("the builder's warranty goes into the apartment; what the contract does not say stays as on the card", async () => {
    const { id } = await apartment();
    await service.from("properties").update({ bedek_contractor_name: "מהכרטיס", bedek_end: "2027-01-31" }).eq("id", id);
    const { error } = await save(id, { bedekStart: "2026-06-01", bedekEnd: "2027-05-31", bedekContractorName: null, bedekContractorPhone: "04-8001234" });
    expect(error).toBeNull();
    const { data } = await service.from("properties").select("bedek_start, bedek_end, bedek_contractor_name, bedek_contractor_phone").eq("id", id).single();
    expect(data).toEqual({ bedek_start: "2026-06-01", bedek_end: "2027-05-31", bedek_contractor_name: "מהכרטיס", bedek_contractor_phone: "04-8001234" });
  });

  const addendum = async (propertyId: string, over: object) => {
    const li = await signedInClient(SEED_USERS.li.email, SEED_USERS.li.password);
    return li.rpc("save_contract_addendum", { p_document_path: await draft(), p_fields: over, p_property_id: propertyId });
  };

  it("an addendum updates the same lease and is kept beside the contract; tenants, guarantees and the link stay", async () => {
    const { id } = await apartment();
    const leaseId = (await save(id)).data.leaseId as string;
    await service.from("leases").update({ renewal_status: "renewing" }).eq("id", leaseId);
    const read = async () =>
      (await service.from("leases").select("token, start_date, end_date, rent, renewal_status, lease_tenants(name), guarantees(kind), lease_documents(kind)").eq("id", leaseId).single()).data!;
    const before = await read();

    expect((await addendum(id, { rent: 1100 })).error).toBeNull();
    expect(await read()).toMatchObject({ rent: 1100, end_date: before.end_date, renewal_status: "renewing" });

    const { data, error } = await addendum(id, { endDate: "2028-12-31", tenants: [{ name: "אחר" }] });
    expect(error).toBeNull();
    expect(data).toEqual({ propertyId: id, leaseId });
    const after = await read();
    expect(after).toMatchObject({ ...before, rent: 1100, end_date: "2028-12-31", renewal_status: null, lease_documents: expect.anything() });
    expect(after.lease_documents.map((d) => d.kind).sort()).toEqual(["addendum", "addendum", "contract"]);
    const { data: d } = await service.from("contract_drafts").select("status, property_id").eq("path", paths.at(-1)!).single();
    expect(d).toEqual({ status: "approved", property_id: id });
  });

  it("an addendum is refused without a contract to add to, and when it would end before the start; nothing changes", async () => {
    const { id, leaseId } = await apartment({ end_date: "2026-12-31", rent: 900 });
    expect((await addendum(id, { rent: 1 })).error?.code).toBe("FL003");
    await save(id, { startDate: null });
    expect((await addendum(id, { endDate: "2020-01-01", rent: 1 })).error?.code).toBe("23514");
    const { data } = await service.from("leases").select("rent, lease_documents(kind)").eq("id", leaseId!).single();
    expect(data).toEqual({ rent: 1000, lease_documents: [{ kind: "contract" }] });
  });

  it("an apartment that does not exist is refused", async () => {
    expect((await save(randomUUID())).error?.code).toBe("P0002");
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
      { path: a, originalName: "  חוזה א.pdf ", apartment: "new" },
      { path: missing, originalName: "חסר.pdf", apartment: "new" },
      { path: b, originalName: "חוזה ב.pdf", apartment: "new" },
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
      [{ path: "tickets/x.pdf", originalName: "x", apartment: "new" }],
      [{ path: `contracts/${randomUUID()}.exe`, originalName: "x", apartment: "new" }],
      [{ path: ok, originalName: 5, apartment: "new" }],
      [{ path: ok, originalName: "a", apartment: "new" }, { path: ok, originalName: "b", apartment: "new" }],
      [{ path: ok, originalName: "a" }],
      [{ path: ok, originalName: "a", apartment: "" }],
      [{ path: ok, originalName: "a", apartment: "herzl" }],
      "not a list",
    ]) {
      expect(await createDraftRows(li, items), JSON.stringify(items)).toEqual({ ok: false });
    }
    const stranger = await signedInClient(SEED_USERS.stranger.email, SEED_USERS.stranger.password);
    const res = await createDraftRows(stranger, [{ path: ok, originalName: "x", apartment: "new" }]);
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
      const res = await createDraftRows(li, [{ path: saved, originalName: "חטיפה.pdf", apartment: "new" }]);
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
    const res = await createDraftRows(li, [{ path: big, originalName: "גדול.pdf", apartment: "new" }]);
    expect(res.ok && res.ids).toEqual([null]);
    const { data } = await service.storage.from(PRIVATE_BUCKET).exists(big);
    expect(data).toBe(false);
  });
});
