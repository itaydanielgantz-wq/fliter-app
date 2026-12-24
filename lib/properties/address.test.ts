import { describe, expect, it } from "vitest";
import { formatAddress } from "./address";

describe("formatAddress: street and number, flat, city", () => {
  it("is one order everywhere", () => {
    expect(formatAddress({ address: "איגר 14", unit: "26", city: "תל אביב" })).toBe("איגר 14, דירה 26, תל אביב");
  });
  it("leaves out what is missing, with no stray commas or spaces", () => {
    expect(formatAddress({ address: " הרצל  40 ", unit: " ", city: "" })).toBe("הרצל 40");
    expect(formatAddress({ address: "הרצל 40", unit: null, city: null })).toBe("הרצל 40");
  });
  it("names the floor when there is no flat number, and only then", () => {
    expect(formatAddress({ address: "הרצל 40", unit: null, floor: "2", city: "חולון" })).toBe("הרצל 40, קומה 2, חולון");
    expect(formatAddress({ address: "הרצל 40", unit: "8", floor: "2", city: "חולון" })).toBe("הרצל 40, דירה 8, חולון");
    expect(formatAddress({ address: "הרצל 40", unit: null, floor: "קרקע", city: "חולון" })).toBe("הרצל 40, קומת קרקע, חולון");
    expect(formatAddress({ address: "הרצל 40", unit: null, floor: "-1", city: "חולון" })).toBe("הרצל 40, קומה \u200e-1, חולון");
  });
});
