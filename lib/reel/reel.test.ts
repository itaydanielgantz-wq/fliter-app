import { describe, expect, it } from "vitest";
import { fallbackPlan, reelSource, reelTexts, MAX_SHOTS } from "./reel";

const apartment = { address: "דיזנגוף 120, כניסה ב", city: "תל אביב", rooms: "3.0", size_sqm: "70.00", asking_price: "6500.00" };

describe("reelTexts", () => {
  it("takes the words from the apartment's card", () => {
    expect(reelTexts(apartment)).toEqual({
      dealLabel: "להשכרה",
      priceText: "6,500 ₪",
      hookLine: "3 חדרים · תל אביב, דיזנגוף",
      strip: "3 חדרים · 70 מ״ר · 6,500 ₪",
      phone: "054-660-4032",
    });
  });
  it("leaves out what is not known, and says one room in words", () => {
    expect(reelTexts({ ...apartment, rooms: null, size_sqm: null })).toMatchObject({ hookLine: "תל אביב, דיזנגוף", strip: "6,500 ₪" });
    expect(reelTexts({ ...apartment, rooms: 1 })?.hookLine).toBe("חדר אחד · תל אביב, דיזנגוף");
  });
  it("puts the neighbourhood first when the card has one", () => {
    expect(reelTexts({ ...apartment, address: "איגר 14", city: "תל אביב (נווה שאנן)" })?.hookLine).toBe("3 חדרים · נווה שאנן, תל אביב");
  });
  it("never shows the house number", () => {
    expect(JSON.stringify(reelTexts(apartment))).not.toContain("120");
  });
  it("has no reel without a monthly rent", () => {
    expect(reelTexts({ ...apartment, asking_price: null })).toBeNull();
    expect(reelTexts({ ...apartment, asking_price: 2_600_000 })).toBeNull(); // a sale price
  });
});

describe("reelSource", () => {
  const made = reelSource(apartment, ["a.jpg", "b.jpg"]);
  it("stays the same while the card and the photos do", () => {
    expect(reelSource({ ...apartment, asking_price: 6500 }, ["a.jpg", "b.jpg"])).toBe(made);
  });
  it("changes with the rent or the photos, so an old reel is not posted", () => {
    expect(reelSource({ ...apartment, asking_price: 6900 }, ["a.jpg", "b.jpg"])).not.toBe(made);
    expect(reelSource(apartment, ["a.jpg", "c.jpg"])).not.toBe(made);
  });
});

it("fallbackPlan: upload order, no labels, no more than the reel holds", () => {
  const plan = fallbackPlan(12);
  expect(plan).toMatchObject({ hook: 0, cover: 0 });
  expect(plan.order).toHaveLength(MAX_SHOTS);
  expect(plan.order[1]).toEqual({ index: 1, label: "" });
});
