import { describe, expect, it } from "vitest";
import { countLabel, endedLeases, endingDetail, faultCounts, faultsDetail, monthlyRent, vacancies, vacantBasis, vacantDetail } from "./tiles";

const today = "2026-12-23";
const now = new Date("2026-12-23T10:00:00Z");

describe("faults tile", () => {
  it("says how long the oldest open fault has waited", () => {
    const at = (created_at: string) => ({ created_at, status: "new" });
    expect(faultsDetail([], now)).toBe("אין תקלות פתוחות");
    expect(faultsDetail([at("2026-12-23T07:00:00Z")], now)).toBe("הישנה ביותר: מהיום");
    expect(faultsDetail([at("2026-12-23T07:00:00Z"), at("2026-12-20T07:00:00Z")], now)).toBe("הישנה ביותר: 3 ימים");
    expect(faultsDetail([at("2026-12-22T07:00:00Z")], now)).toBe("הישנה ביותר: יום אחד");
    expect(faultsDetail([at("2026-12-21T07:00:00Z")], now)).toBe("הישנה ביותר: יומיים");
  });
  it("counts by status in the order of the work, without the empty ones", () => {
    const s = (status: string) => ({ created_at: "2026-12-20T07:00:00Z", status });
    expect(faultCounts([s("scheduled"), s("new"), s("new"), s("awaiting_owner")])).toEqual([
      { status: "new", count: 2 },
      { status: "awaiting_owner", count: 1 },
      { status: "scheduled", count: 1 },
    ]);
  });
});

describe("leases tile", () => {
  const lease = (id: string, status: string, end_date: string | null) => ({ id, status, end_date });
  it("finds active leases whose end has passed, the longest first", () => {
    const rows = [lease("a", "active", "2026-12-22"), lease("b", "active", "2026-09-14"), lease("c", "ended", "2026-01-01"), lease("d", "active", today), lease("e", "active", null)];
    expect(endedLeases(rows, today).map((l) => [l.lease.id, l.days])).toEqual([["b", 100], ["a", 1]]);
  });
  it("names the closest end, or the ones that have passed", () => {
    expect(endingDetail([], 0)).toBe("ב-90 הימים הקרובים");
    expect(endingDetail([40, 12], 0)).toBe("הקרוב ביותר: בעוד 12 יום");
    expect(endingDetail([5], 0)).toBe("הקרוב ביותר: בעוד 5 ימים");
    expect(endingDetail([1], 0)).toBe("הקרוב ביותר: מחר");
    expect(endingDetail([0], 0)).toBe("הקרוב ביותר: היום");
    expect(endingDetail([12], 1)).toBe("חוזה אחד כבר הסתיים");
    expect(endingDetail([12], 2)).toBe("2 חוזים כבר הסתיימו");
  });
});

describe("vacant tile", () => {
  const p = (id: string, asking_price: number | null, vacant_since: string | null, status = "vacant") => ({ id, asking_price, vacant_since, status });
  it("a sale price is not a monthly rent", () => {
    expect(monthlyRent(6500)).toBe(6500);
    expect(monthlyRent("8000.00")).toBe(8000);
    expect(monthlyRent(2_600_000)).toBeNull();
    expect(monthlyRent(0)).toBeNull();
    expect(monthlyRent(null)).toBeNull();
  });
  it("lists the empty apartments, the longest first and the unknown last, and sums only known rents", () => {
    const v = vacancies(
      [p("new", 6500, "2026-12-14"), p("unknown", null, null), p("old", null, "2026-12-02"), p("sale", 2_600_000, null), p("rented", 9000, null, "occupied")],
      [{ property_id: "old", rent: "5000", end_date: "2026-12-01" }, { property_id: "old", rent: 4000, end_date: "2025-12-01" }],
      today,
    );
    expect(v.rows.map((r) => [r.property.id, r.days, r.rent])).toEqual([["old", 21, 5000], ["new", 9, 6500], ["unknown", null, null], ["sale", null, null]]);
    expect(v.total).toBe(11500);
    expect(v.priced).toBe(2);
  });
  it("says how much stands empty and on how many apartments that is based", () => {
    expect(vacantDetail({ rows: [], total: 0, priced: 0 })).toBe("כל הדירות מושכרות");
    const rows = Array.from({ length: 11 }, (_, i) => ({ property: { id: String(i) }, days: null, rent: null }));
    expect(vacantDetail({ rows, total: 0, priced: 0 })).toBe("חסר שכר מבוקש");
    expect(vacantDetail({ rows, total: 33000, priced: 4 })).toBe("ריק: 33,000 ₪ בחודש (4 מ-11)");
    expect(vacantDetail({ rows, total: 33000, priced: 11 })).toBe("ריק: 33,000 ₪ בחודש");
  });
});

it("days in words", () => {
  expect([0, 1, 2, 3, 10, 11, 21].map(countLabel)).toEqual(["מהיום", "יום אחד", "יומיים", "3 ימים", "10 ימים", "11 יום", "21 יום"]);
});

describe("vacantBasis", () => {
  it("says how many apartments the amount is based on", () => {
    expect(vacantBasis({ rows: [1, 2, 3], priced: 2 })).toBe("לפי 2 מתוך 3 דירות פנויות");
    expect(vacantBasis({ rows: [1, 2, 3], priced: 3 })).toBe("לפי כל 3 הדירות הפנויות");
    expect(vacantBasis({ rows: [1], priced: 1 })).toBe("לפי הדירה הפנויה היחידה");
    expect(vacantBasis({ rows: [1, 2], priced: 0 })).toBe("עוד לא הוזן שכר מבוקש לאף דירה פנויה");
  });
});
