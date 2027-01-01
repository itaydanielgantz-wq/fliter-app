import { expect, it } from "vitest";
import { feeMissing, monthlyFee } from "./fee";

it("is the fixed amount, or the percent of the rent", () => {
  expect(monthlyFee({ management_fee: "350", management_percent: null }, 5000)).toBe(350);
  expect(monthlyFee({ management_fee: null, management_percent: "7.5" }, "5555")).toBe(416.63);
  expect(monthlyFee({ management_fee: 0, management_percent: null }, 5000)).toBe(0);
});
it("is unknown without a fee, or with a percent of an unknown rent", () => {
  expect(monthlyFee({ management_fee: null, management_percent: null }, 5000)).toBeNull();
  expect(monthlyFee({ management_fee: null, management_percent: 8 }, null)).toBeNull();
});
it("is missing only when neither was typed in", () => {
  expect(feeMissing({ management_fee: null, management_percent: null })).toBe(true);
  expect(feeMissing({ management_fee: null, management_percent: 8 })).toBe(false);
  expect(feeMissing({ management_fee: 0, management_percent: null })).toBe(false);
});
