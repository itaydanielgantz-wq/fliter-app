// Migration 0006: the apartment details columns exist and keep their checks.
import { afterAll, describe, expect, it } from "vitest";
import { serviceClient } from "./env";

const db = serviceClient();
const created: string[] = [];

afterAll(async () => {
  if (created.length) await db.from("properties").delete().in("id", created);
});

describe("property details (0006)", () => {
  it("stores the sheet's details on a property, owner notes and lease option terms", async () => {
    const { data, error } = await db
      .from("properties")
      .insert({
        address: "בדיקה 1", city: "חולון", floor: "קרקע", size_sqm: 70.12, rooms: 3.5, has_elevator: true,
        balcony: "220 גינה", parking: "2", has_safe_room: false, listing_type: "השכרה", asking_price: 6500,
        notes: "חניה 33", contract_note: "חוזה ✓", parking_rental: "250 ₪/חודש", has_photos: true,
      })
      .select("id, size_sqm, rooms, floor")
      .single();
    expect(error).toBeNull();
    created.push(data!.id);
    expect(data).toMatchObject({ size_sqm: 70.12, rooms: 3.5, floor: "קרקע" });
    const { error: ownerError } = await db.from("owners").select("notes").limit(1);
    const { error: leaseError } = await db.from("leases").select("option_terms").limit(1);
    expect(ownerError).toBeNull();
    expect(leaseError).toBeNull();
  });

  it("rejects a non-positive size", async () => {
    const { error } = await db.from("properties").insert({ address: "בדיקה 2", city: "חולון", size_sqm: 0 });
    expect(error).not.toBeNull();
  });
});
