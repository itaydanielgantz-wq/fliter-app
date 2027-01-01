import { describe, expect, it } from "vitest";
import { monthActuals, percentOf, readTargetForm, targetFor, type TargetRow } from "./target";

const row = (month: string, rent: number | null = 1): TargetRow => ({ month, rent, management: null, commission: null });

describe("targetFor", () => {
  const rows = [row("2026-10-01", 10), row("2026-12-01", 12), row("2027-01-01", 1)];
  it("takes the month's own target", () => {
    expect(targetFor(rows, "2026-12-21")).toEqual({ row: rows[1], carried: false });
  });
  it("carries over the last earlier target, never a later one", () => {
    expect(targetFor(rows, "2026-11-03")).toEqual({ row: rows[0], carried: true });
    expect(targetFor(rows, "2026-09-30")).toBeNull();
    expect(targetFor([], "2026-12-21")).toBeNull();
  });
});

describe("monthActuals", () => {
  const properties = [
    { status: "occupied", management_fee: 300, management_percent: null, rent: 5000 },
    { status: "occupied", management_fee: "250.50", management_percent: null, rent: null },
    { status: "occupied", management_fee: null, management_percent: "8", rent: "5000" },
    { status: "occupied", management_fee: null, management_percent: null, rent: 5000 },
    { status: "vacant", management_fee: 900, management_percent: null, rent: null },
  ];
  it("counts fees of rented apartments only, and says how many have none", () => {
    const a = monthActuals({ rent: 13000, properties, closed: [], today: "2026-12-21" });
    expect(a).toEqual({ rent: 13000, management: 950.5, commission: 0, feesMissing: 1 });
  });
  it("counts commissions of faults closed this month, by the date in Israel", () => {
    const closed = [
      { closed_at: "2026-11-30T22:30:00Z", commission: 40 }, // 00:30 on 1.12 in Israel
      { closed_at: "2026-11-30T21:30:00Z", commission: 1000 }, // 23:30 on 30.11 in Israel
      { closed_at: "2026-12-15T10:00:00Z", commission: "12.5" },
      { closed_at: "2026-12-16T10:00:00Z", commission: null },
    ];
    expect(monthActuals({ rent: 0, properties: [], closed, today: "2026-12-21" }).commission).toBe(52.5);
  });
});

describe("percentOf", () => {
  it("is rounded down, so 100% means the target was reached", () => {
    expect(percentOf(9999, 10000)).toBe(99);
    expect(percentOf(10000, 10000)).toBe(100);
    expect(percentOf(15000, 10000)).toBe(150);
  });
  it("is null without a target", () => {
    expect(percentOf(5, null)).toBeNull();
    expect(percentOf(5, 0)).toBeNull();
  });
});

describe("readTargetForm", () => {
  it("reads amounts with commas and ₪, and keeps an empty line empty", () => {
    expect(readTargetForm({ rent: "300,000 ₪", management: "", commission: "1500" })).toEqual({
      ok: true,
      fields: { rent: 300000, management: null, commission: 1500 },
    });
  });
  it("refuses what is not an amount, and an empty form", () => {
    expect(readTargetForm({ rent: "הרבה", management: "", commission: "" })).toMatchObject({ ok: false });
    expect(readTargetForm({ rent: "", management: " ", commission: "" })).toMatchObject({ ok: false });
  });
});
