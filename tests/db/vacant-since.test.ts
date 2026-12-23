// Migration 0016: "פנויה מאז" on the apartment. It fills itself when a lease ends and clears when the apartment is rented.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { todayInIsrael } from "@/lib/leases/reminders";
import { SEED_USERS } from "../fixtures/seed";
import { acquireLock, ROW_COUNTS_LOCK } from "../../e2e/helpers/lock";
import { serviceClient, signedInClient } from "./env";

const db = serviceClient();
let id = "";
let release = () => {};
beforeAll(async () => {
  release = await acquireLock(ROW_COUNTS_LOCK); // transfer.test counts the apartments
}, 60_000);
afterAll(async () => {
  await db.from("leases").delete().eq("property_id", id);
  await db.from("properties").delete().eq("id", id);
  release();
});

const fields = {
  address: "בדיקת פינוי 1", city: "חולון", unit: null, ownerId: null, ownerName: null, ownerPhone: null, approvalLimit: 500,
  managementFee: null, rent: 6000, bedekStart: null, bedekEnd: null, bedekContractorName: null, bedekContractorPhone: null,
};
const since = async () => (await db.from("properties").select("vacant_since").eq("id", id).single()).data!.vacant_since;

describe("vacant_since (0016)", () => {
  it("is saved from the form, kept by a form that doesn't send it, and cleared by an empty one", async () => {
    const li = await signedInClient(SEED_USERS.li.email, SEED_USERS.li.password);
    const save = (p_property_id: string | null, more: object) => li.rpc("save_apartment", { p_property_id, p_fields: { ...fields, ...more } });
    const made = await save(null, {});
    expect(made.error).toBeNull();
    id = made.data as string;
    expect(await since()).toBeNull(); // a new apartment: nobody said since when
    await save(id, { vacantSince: "2026-12-01" });
    expect(await since()).toBe("2026-12-01");
    await save(id, {});
    expect(await since()).toBe("2026-12-01");
    await save(id, { vacantSince: null });
    expect(await since()).toBeNull();
    await save(id, { vacantSince: "2026-12-01" });
  });

  it("clears when the apartment is rented, and is today when its lease ends", async () => {
    await db.from("properties").update({ status: "occupied" }).eq("id", id);
    expect(await since()).toBeNull();
    const { data: lease } = await db.from("leases").insert({ property_id: id, rent: 6000 }).select("id").single();
    const li = await signedInClient(SEED_USERS.li.email, SEED_USERS.li.password);
    await li.rpc("save_apartment", { p_property_id: id, p_fields: { ...fields, vacantSince: "2026-12-01" } });
    expect(await since()).toBeNull(); // rented: the date has no meaning
    const { error } = await li.rpc("end_lease", { p_lease_id: lease!.id });
    expect(error).toBeNull();
    expect(await since()).toBe(todayInIsrael());
  });
});
