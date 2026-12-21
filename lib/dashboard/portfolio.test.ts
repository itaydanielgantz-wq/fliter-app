import { describe, expect, it } from "vitest";
import { incomeByMonth, leaseCovers, monthlyIncome, portfolio, shortMonth, type LeaseForIncome } from "./portfolio";

const lease = (over: Partial<LeaseForIncome>): LeaseForIncome => ({
  property_id: "p1",
  start_date: "2026-01-01",
  end_date: "2026-12-31",
  rent: 5000,
  status: "active",
  ...over,
});

describe("leaseCovers", () => {
  it("covers days inside the range, inclusive", () => {
    expect(leaseCovers(lease({}), "2026-01-01")).toBe(true);
    expect(leaseCovers(lease({}), "2026-12-31")).toBe(true);
    expect(leaseCovers(lease({}), "2027-01-01")).toBe(false);
  });
  it("treats missing dates as open-ended, except an ended lease without an end", () => {
    expect(leaseCovers(lease({ start_date: null, end_date: null }), "2030-05-05")).toBe(true);
    expect(leaseCovers(lease({ status: "ended", end_date: null }), "2026-05-05")).toBe(false);
  });
});

describe("monthlyIncome", () => {
  it("sums the rent of active leases that cover today", () => {
    const ls = [
      lease({ rent: 5000 }),
      lease({ rent: "6200.50", property_id: "p2" }),
      lease({ rent: 9000, status: "ended" }),
      lease({ rent: 4000, start_date: "2027-01-01", end_date: null }),
      lease({ rent: null }),
    ];
    expect(monthlyIncome(ls, "2026-12-21")).toBe(11200.5);
  });
});

describe("incomeByMonth", () => {
  it("returns 12 months ending with this month, counting ended leases in their months", () => {
    const ls = [lease({ rent: 5000, start_date: "2026-06-01", end_date: null }), lease({ rent: 3000, status: "ended", start_date: "2025-01-01", end_date: "2026-03-31" })];
    const months = incomeByMonth(ls, "2026-12-21");
    expect(months).toHaveLength(12);
    expect(months[0]).toEqual({ month: "2026-01", total: 3000, current: false });
    expect(months[3].total).toBe(0); // April: neither
    expect(months[5].total).toBe(5000); // June
    expect(months[11]).toEqual({ month: "2026-12", total: 5000, current: true });
  });
  it("crosses the year boundary", () => {
    expect(incomeByMonth([], "2026-02-10", 3).map((m) => m.month)).toEqual(["2025-12", "2026-01", "2026-02"]);
  });
});

describe("portfolio", () => {
  it("counts occupied, vacant, ending within 120 days and apartments with an open fault", () => {
    const props = [
      { id: "a", status: "occupied" },
      { id: "b", status: "occupied" },
      { id: "c", status: "vacant" },
    ];
    const ls = [
      lease({ property_id: "a", end_date: "2027-02-01" }), // 42 days
      lease({ property_id: "b", end_date: "2027-12-01" }), // far
      lease({ property_id: "c", end_date: "2027-01-01", status: "ended" }),
    ];
    expect(portfolio(props, ls, ["a", "a", "c", "zzz"], "2026-12-21")).toEqual({
      total: 3,
      occupied: 2,
      vacant: 1,
      ending: 1,
      withOpenFault: 2,
    });
  });
});

describe("shortMonth", () => {
  it("gives a Hebrew month name", () => {
    expect(shortMonth("2026-12")).toMatch(/דצמ/);
  });
});
