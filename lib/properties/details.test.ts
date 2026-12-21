import { describe, expect, it } from "vitest";
import { propertyFacts } from "./details";

const empty = {
  floor: null, size_sqm: null, rooms: null, has_elevator: null, balcony: null, parking: null, has_safe_room: null,
  listing_type: null, asking_price: null, notes: null, contract_note: null, parking_rental: null, has_photos: null,
};

describe("propertyFacts", () => {
  it("lists only the details that are filled, in a fixed order, in Hebrew", () => {
    expect(
      propertyFacts({
        ...empty, floor: "קרקע", size_sqm: "70.12", rooms: 3.5, has_elevator: false, balcony: "220 גינה", parking: "2",
        has_safe_room: true, listing_type: "השכרה (בניהול)", asking_price: "6500", notes: "חניה 33", contract_note: "חוזה ✓",
        parking_rental: "250 ₪/חודש",
      }),
    ).toEqual([
      { label: "סוג", value: "השכרה (בניהול)" },
      { label: "קומה", value: "קרקע" },
      { label: "שטח", value: "70.12 מ״ר" },
      { label: "חדרים", value: "3.5" },
      { label: "מעלית", value: "אין" },
      { label: "ממ״ד", value: "יש" },
      { label: "מרפסת", value: "220 גינה" },
      { label: "חניה", value: "2" },
      { label: "חניה להשכרה", value: "250 ₪/חודש" },
      { label: "מחיר מבוקש", value: "6,500 ₪", ltr: true },
      { label: "חוזה בגיליון", value: "חוזה ✓" },
      { label: "הערות", value: "חניה 33" },
    ]);
  });

  it("returns nothing when no detail is filled", () => {
    expect(propertyFacts(empty)).toEqual([]);
  });
});
