import { describe, expect, it } from "vitest";
import { incomeBreakdown, incomeMonths } from "./income";

const TODAY = "2026-12-23";
const lease = (property_id: string, rent: number | null, more: object = {}) => ({ property_id, rent, status: "active", start_date: null, end_date: null, ...more });

describe("incomeMonths", () => {
  it("in the first month shows it alone, with room for the next ones and no invented past", () => {
    const { months, since } = incomeMonths([{ month: "2026-12-01", total: "100" }], 5000, TODAY);
    expect(months).toEqual([
      { month: "2026-12", total: 5000, current: true },
      ...["2027-01", "2027-02", "2027-03", "2027-04", "2027-05"].map((month) => ({ month, total: null, current: false })),
    ]);
    expect(since).toBeNull();
  });

  it("shows the saved months, a month nobody recorded stays empty, and this month is the live amount", () => {
    const saved = [
      { month: "2026-09-01", total: 4000 },
      { month: "2026-11-01", total: 4500 },
    ];
    const { months, since } = incomeMonths(saved, 5000, TODAY);
    expect(months.map((m) => [m.month, m.total])).toEqual([
      ["2026-09", 4000], ["2026-10", null], ["2026-11", 4500], ["2026-12", 5000], ["2027-01", null], ["2027-02", null],
    ]);
    expect(since).toBe("2026-09");
  });

  it("holds 12 months at most, ending with this one", () => {
    const saved = Array.from({ length: 14 }, (_, i) => ({ month: new Date(Date.UTC(2025, 10 + i, 1)).toISOString().slice(0, 10), total: 1 }));
    const { months } = incomeMonths(saved, 5000, TODAY);
    expect(months).toHaveLength(12);
    expect(months[0].month).toBe("2026-01");
    expect(months.at(-1)).toEqual({ month: "2026-12", total: 5000, current: true });
  });
});

describe("incomeBreakdown", () => {
  const leases = [
    lease("a", 5000),
    lease("b", "4500.5" as unknown as number),
    lease("over", 6000, { end_date: "2026-12-01" }),
    lease("soon", 7000, { start_date: "2027-01-01" }),
    lease("unknown", null),
    lease("past", 9000, { status: "ended", end_date: "2026-12-30" }),
  ];

  it("says how many active leases the amount is made of, and what is left out and why", () => {
    expect(incomeBreakdown(leases, TODAY, [])).toEqual({
      active: 5,
      counted: { count: 2, total: 9500.5 },
      ended: { count: 1, total: 6000 },
      future: { count: 1, total: 7000 },
      noRent: 1,
      changes: null,
    });
  });

  it("against last month: what was added, what dropped and what changed", () => {
    const { changes } = incomeBreakdown(leases, TODAY, [
      { property_id: "b", rent: "4000.00" },
      { property_id: "gone", rent: 3000 },
    ]);
    expect(changes).toEqual([
      { property_id: "a", from: null, to: 5000 },
      { property_id: "gone", from: 3000, to: null },
      { property_id: "b", from: 4000, to: 4500.5 },
    ]);
  });
});
