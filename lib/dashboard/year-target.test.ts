import { describe, expect, it } from "vitest";
import { readYearTarget, yearProgress } from "./year-target";

const saved = [
  { month: "2026-12-01", total: 90000 },
  { month: "2027-01-01", total: "100000" },
  { month: "2027-02-01", total: 110000 },
  { month: "2027-03-01", total: 5 }, // this month as it was recorded earlier: the live amount counts
];
const targets = [{ year: 2026, rent: 900000 }, { year: 2027, rent: "1000000" }];

describe("yearProgress", () => {
  it("adds up this year's months and says how much is left", () => {
    expect(yearProgress(saved, 120000, targets, "2027-03-10")).toEqual({
      year: 2027, made: 330000, goal: 1000000, percent: 33, left: 670000, from: 2027,
    });
  });
  it("nothing is left once the target is reached", () => {
    expect(yearProgress([], 1200000, targets, "2027-01-10")).toMatchObject({ percent: 120, left: 0 });
  });
  it("last year's target holds until a new one is set, a later one never counts", () => {
    expect(yearProgress([], 1, targets, "2028-01-10")).toMatchObject({ year: 2028, goal: 1000000, from: 2027 });
    expect(yearProgress([], 1, targets, "2025-01-10")).toMatchObject({ goal: null, percent: null, left: null, from: null });
  });
});

it("readYearTarget wants an amount above zero", () => {
  expect(readYearTarget("3,000,000 ₪")).toEqual({ ok: true, rent: 3000000 });
  for (const t of ["", "0", "הרבה"]) expect(readYearTarget(t)).toMatchObject({ ok: false });
});
