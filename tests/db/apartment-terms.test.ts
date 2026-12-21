// Migration 0008: the approval limit and management fee on the apartment, and save_apartment.
import { afterAll, describe, expect, it } from "vitest";
import { SEED_USERS } from "../fixtures/seed";
import { serviceClient, signedInClient } from "./env";

const db = serviceClient();
const created: string[] = [];
const owners: string[] = [];

afterAll(async () => {
  if (created.length) {
    await db.from("leases").delete().in("property_id", created);
    await db.from("properties").delete().in("id", created);
  }
  if (owners.length) await db.from("owners").delete().in("id", owners);
});

const fields = {
  address: "בדיקת תנאים 1", city: "חולון", unit: "2", ownerId: null, ownerName: "בעלים לבדיקה", ownerPhone: "050-1112222",
  approvalLimit: 900, managementFee: 350, rent: 6100, bedekStart: null, bedekEnd: "2030-01-01",
  bedekContractorName: "קבלן", bedekContractorPhone: null,
};

describe("save_apartment (0008)", () => {
  it("a new apartment is vacant, with the new owner, its own limit, and the rent as the asking price", async () => {
    const li = await signedInClient(SEED_USERS.li.email, SEED_USERS.li.password);
    const { data: id, error } = await li.rpc("save_apartment", { p_property_id: null, p_fields: fields });
    expect(error).toBeNull();
    created.push(id as string);
    const { data } = await db.from("properties").select("*, owners(id, name, phone)").eq("id", id).single();
    owners.push(data!.owners.id);
    expect(data).toMatchObject({
      status: "vacant", unit: "2", approval_limit: 900, management_fee: 350, asking_price: 6100, bedek_end: "2030-01-01",
      owners: { name: "בעלים לבדיקה", phone: "050-1112222" },
    });
  });

  it("on a rented apartment the rent goes to the active lease only", async () => {
    const id = created[0];
    const { data: lease } = await db.from("leases").insert({ property_id: id, rent: 5000 }).select("id").single();
    const tal = await signedInClient(SEED_USERS.tal.email, SEED_USERS.tal.password);
    const { error } = await tal.rpc("save_apartment", {
      p_property_id: id,
      p_fields: { ...fields, ownerName: null, ownerId: owners[0], rent: 5500, approvalLimit: 0 },
    });
    expect(error).toBeNull();
    const { data: after } = await db.from("leases").select("rent").eq("id", lease!.id).single();
    const { data: p } = await db.from("properties").select("asking_price, approval_limit, owner_id").eq("id", id).single();
    expect(after!.rent).toBe(5500);
    expect(p).toMatchObject({ asking_price: 6100, approval_limit: 0, owner_id: owners[0] });
  });

  it("a stranger can't use it", async () => {
    const stranger = await signedInClient(SEED_USERS.stranger.email, SEED_USERS.stranger.password);
    const { error } = await stranger.rpc("save_apartment", { p_property_id: null, p_fields: fields });
    expect(error?.code).toBe("42501");
  });
});
