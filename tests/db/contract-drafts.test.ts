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
