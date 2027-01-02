import { describe, expect, it } from "vitest";
import { fixHref, isApartmentGap, lacks, missingItems, type GapApartment } from "./missing";

const apt = (more: Partial<GapApartment> = {}): GapApartment => ({
  id: "p1",
  status: "occupied",
  management_fee: 300,
  management_percent: null,
  asking_price: null,
  vacant_since: null,
  bedek_end: "2027-01-01",
  owner: { phone: "052-7001001" },
  tenants: [{ phone: "050-1234567" }],
  ...more,
});
const vacant = (more: Partial<GapApartment> = {}) => apt({ status: "vacant", management_fee: null, tenants: [], asking_price: 6000, vacant_since: "2026-12-01", ...more });

describe("missingItems", () => {
  it("is empty when everything is in", () => {
    expect(missingItems({ apartments: [apt(), vacant()], vendors: 3, hasTarget: true })).toEqual([]);
  });

  it("names each gap with its count and out of how many, and where to fill it in", () => {
    const items = missingItems({
      apartments: [
        apt({ management_fee: null, bedek_end: null, tenants: [{ phone: "123" }, { phone: null }] }),
        apt({ bedek_end: null, owner: { phone: null } }),
        vacant({ bedek_end: null, asking_price: 2600000, vacant_since: null, owner: null }),
      ],
      vendors: 0,
      hasTarget: false,
    });
    expect(items.map((i) => [i.key, i.detail])).toEqual([
      ["prices", "דירה פנויה אחת מתוך 1"],
      ["dates", "דירה פנויה אחת מתוך 1"],
      ["fees", "דירה מושכרת אחת מתוך 2"],
      ["tenant_phones", "דירה מושכרת אחת מתוך 2"],
      ["owner_phones", "2 דירות מתוך 3"],
      ["vendors", "עוד לא הוזן אף ספק"],
      ["target", "עוד לא נקבע יעד"],
      ["bedek", "עוד לא סומנה דירה בתקופת בדק"],
    ]);
    expect(items[0].href).toBe("/properties?missing=prices");
    expect(items.find((i) => i.key === "vendors")!.href).toBe("/vendors");
  });

  it("asks for a phone only when no tenant of the lease has one that works", () => {
    expect(lacks("tenant_phones", apt({ tenants: [{ phone: null }, { phone: "0501234567" }] }))).toBe(false);
    expect(lacks("tenant_phones", vacant())).toBe(false);
  });
});

describe("fixHref", () => {
  it("opens the field itself: the card for a phone, the form for the rest", () => {
    expect(fixHref("tenant_phones", apt())).toBe("/properties/p1#tenants");
    expect(fixHref("owner_phones", apt())).toBe("/properties/p1#owner");
    expect(fixHref("owner_phones", apt({ owner: null }))).toBe("/properties/p1/edit");
    expect(fixHref("fees", apt())).toBe("/properties/p1/edit");
  });
  it("only the apartment gaps are a filter", () => {
    expect(isApartmentGap("fees")).toBe(true);
    expect(isApartmentGap("vendors")).toBe(false);
    expect(isApartmentGap(undefined)).toBe(false);
  });
});
