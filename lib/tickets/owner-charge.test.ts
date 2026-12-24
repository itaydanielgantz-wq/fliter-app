import { describe, expect, it } from "vitest";
import { closedEventText, unapprovedCharge, unapprovedChargeText } from "./owner-charge";

const base = { payer: "owner" as const, vendorCost: 900, ownerCharge: null, limit: 500, estimatedCost: null, approved: false };

describe("unapprovedCharge", () => {
  it("is the amount the owner pays when it is above the limit and he never approved", () => {
    expect(unapprovedCharge(base)).toEqual({ amount: 900, approvedCost: null });
  });

  it("takes the owner charge over the vendor cost", () => {
    expect(unapprovedCharge({ ...base, vendorCost: 450, ownerCharge: 550 })).toEqual({ amount: 550, approvedCost: null });
    expect(unapprovedCharge({ ...base, vendorCost: 900, ownerCharge: 400 })).toBeNull();
  });

  it("asks when the owner pays the vendor directly and is charged 0", () => {
    expect(unapprovedCharge({ ...base, ownerCharge: 0 })).toEqual({ amount: 900, approvedCost: null });
    expect(unapprovedCharge({ ...base, vendorCost: 400, ownerCharge: 0 })).toBeNull();
    expect(unapprovedCharge({ ...base, payer: "tenant", ownerCharge: 0 })).toBeNull();
  });

  it("is null at the limit", () => {
    expect(unapprovedCharge({ ...base, vendorCost: 500 })).toBeNull();
  });

  it("is null up to the cost he approved, and not above it", () => {
    const approved = { ...base, estimatedCost: 800, approved: true };
    expect(unapprovedCharge({ ...approved, vendorCost: 800 })).toBeNull();
    expect(unapprovedCharge({ ...approved, vendorCost: 850, ownerCharge: 950 })).toEqual({ amount: 950, approvedCost: 800 });
  });

  it("is null when someone else pays, unless the owner is charged anyway", () => {
    expect(unapprovedCharge({ ...base, payer: "tenant" })).toBeNull();
    expect(unapprovedCharge({ ...base, payer: "fliter" })).toBeNull();
    expect(unapprovedCharge({ ...base, payer: "fliter", ownerCharge: 700 })).toEqual({ amount: 700, approvedCost: null });
  });

  it("is null while an amount is missing", () => {
    expect(unapprovedCharge({ ...base, vendorCost: null })).toBeNull();
  });
});

describe("unapprovedChargeText", () => {
  it("says he never approved, with the amount and the limit", () => {
    expect(unapprovedChargeText({ amount: 900, approvedCost: null }, 500)).toBe(
      "בעל הדירה עוד לא אישר. הוא משלם 900\u00a0₪, מעל סף האישור של הדירה (500\u00a0₪).",
    );
  });

  it("names the estimate, not the approved sum, when he did approve: a lowered estimate hides what he approved", () => {
    expect(unapprovedChargeText({ amount: 950, approvedCost: 800 }, 500)).toBe(
      "בעל הדירה משלם 950\u00a0₪, יותר מההערכה שרשומה עם האישור שלו (800\u00a0₪).",
    );
  });
});

describe("closedEventText", () => {
  it("is plain when nothing was missing", () => {
    expect(closedEventText(null, 450)).toBe("נסגרה. עלות הספק 450 ₪");
  });

  it("says he did not approve only when no approval is recorded", () => {
    expect(closedEventText({ amount: 900, approvedCost: null }, 900)).toBe("נסגרה בלי אישור בעל הדירה על 900 ₪. עלות הספק 900 ₪");
    expect(closedEventText({ amount: 800, approvedCost: 600 }, 800)).toBe(
      "נסגרה בחיוב של 800 ₪, מעל ההערכה שרשומה עם האישור (600 ₪). עלות הספק 800 ₪",
    );
  });
});
