import { describe, expect, it } from "vitest";
import { daysOpen, isRecurring, needsOwnerApproval, profit, recurringFaults, usualCommission } from "./flags";

const DAY = 86_400_000;
const NOW = "2026-12-20T10:00:00.000Z";
const daysBefore = (n: number) => new Date(Date.parse(NOW) - n * DAY).toISOString();

describe("isRecurring", () => {
  const ticket = { id: "t", category: "מים ואינסטלציה", created_at: NOW };

  it("is true with 2 earlier tickets in the same category 89 days before", () => {
    const history = [
      { id: "a", category: "מים ואינסטלציה", created_at: daysBefore(89) },
      { id: "b", category: "מים ואינסטלציה", created_at: daysBefore(30) },
    ];
    expect(isRecurring(ticket, history)).toBe(true);
  });

  it("is false when one of the 2 is 91 days before", () => {
    const history = [
      { id: "a", category: "מים ואינסטלציה", created_at: daysBefore(91) },
      { id: "b", category: "מים ואינסטלציה", created_at: daysBefore(30) },
    ];
    expect(isRecurring(ticket, history)).toBe(false);
  });

  it("counts exactly 90 days before (the window is inclusive)", () => {
    const history = [
      { id: "a", category: "מים ואינסטלציה", created_at: daysBefore(90) },
      { id: "b", category: "מים ואינסטלציה", created_at: daysBefore(1) },
    ];
    expect(isRecurring(ticket, history)).toBe(true);
  });

  it("is false with only 1 earlier ticket", () => {
    expect(isRecurring(ticket, [{ id: "a", category: "מים ואינסטלציה", created_at: daysBefore(10) }])).toBe(false);
  });

  it("ignores other categories, the ticket itself, and later tickets", () => {
    const history = [
      { id: "t", category: "מים ואינסטלציה", created_at: NOW },
      { id: "a", category: "מים ואינסטלציה", created_at: daysBefore(10) },
      { id: "b", category: "חשמל", created_at: daysBefore(5) },
      { id: "c", category: "מים ואינסטלציה", created_at: new Date(Date.parse(NOW) + DAY).toISOString() },
    ];
    expect(isRecurring(ticket, history)).toBe(false);
  });
});

describe("needsOwnerApproval", () => {
  it("is false at the limit and true above it", () => {
    expect(needsOwnerApproval(500, 500)).toBe(false);
    expect(needsOwnerApproval(501, 500)).toBe(true);
  });
  it("is false with no estimate", () => {
    expect(needsOwnerApproval(null, 500)).toBe(false);
  });
});

describe("daysOpen", () => {
  it("counts whole calendar days in Israel", () => {
    expect(daysOpen(NOW, NOW)).toBe(0);
    expect(daysOpen(daysBefore(12), NOW)).toBe(12);
  });
  it("uses the Israeli date, not UTC: 23:30 Israel time to 00:30 the next day is 1 day", () => {
    // 2026-12-19 23:30 in Israel (UTC+2) = 21:30Z; 2026-12-20 00:30 in Israel = 22:30Z on the 19th.
    expect(daysOpen("2026-12-19T21:30:00.000Z", "2026-12-19T22:30:00.000Z")).toBe(1);
  });
});

describe("recurringFaults", () => {
  const now = new Date("2026-12-21T10:00:00Z");
  const t = (id: string, daysAgo: number, property_id = "p1", category = "מזגן") => ({
    id, property_id, category, created_at: new Date(now.getTime() - daysAgo * 86_400_000).toISOString(),
  });
  it("lists an apartment and category with 3 faults in 90 days, by its last one", () => {
    expect(recurringFaults([t("a", 80), t("b", 1), t("c", 40)], now)).toEqual([{ last: t("b", 1), count: 3 }]);
  });
  it("does not mix apartments or categories, or count faults outside the 90 days", () => {
    expect(recurringFaults([t("a", 1), t("b", 2), t("c", 3, "p2"), t("d", 4, "p1", "חשמל"), t("e", 92)], now)).toEqual([]);
  });
  it("drops what stopped recurring over 90 days ago, and puts the most frequent first", () => {
    const old = [t("a", 91), t("b", 95), t("c", 99)];
    const three = [t("d", 1, "p2"), t("e", 2, "p2"), t("f", 3, "p2")];
    const four = [t("g", 5, "p3"), t("h", 6, "p3"), t("i", 7, "p3"), t("j", 8, "p3")];
    expect(recurringFaults([...old, ...three, ...four], now).map((r) => [r.last.id, r.count])).toEqual([["g", 4], ["d", 3]]);
  });
});

describe("profit", () => {
  it("is the owner charge minus the vendor cost", () => {
    expect(profit(550, 450)).toBe(100);
  });
  it("is null when either amount is missing", () => {
    expect(profit(null, 450)).toBeNull();
    expect(profit(550, null)).toBeNull();
    expect(profit(null, null)).toBeNull();
  });
  it("adds the vendor's commission, which is the whole profit when the owner was not charged", () => {
    expect(profit(550, 450, 45)).toBe(145);
    expect(profit(null, 450, 45)).toBe(45);
    expect(profit(550, null, 45)).toBeNull();
  });
  it("is the commission alone when the owner or tenant pays the vendor directly and the charge is written as 0", () => {
    expect(profit(0, 900, 90, "owner")).toBe(90);
    expect(profit(0, 900, 90, "tenant")).toBe(90);
    expect(profit(0, 900, null, "owner")).toBeNull();
  });
  it("is still a loss when Fliter pays and charges nothing", () => {
    expect(profit(0, 900, null, "fliter")).toBe(-900);
    expect(profit(0, 900, 90, "fliter")).toBe(-810);
  });
});

describe("usualCommission", () => {
  it("is the vendor's percent of the cost, to the agora", () => {
    expect(usualCommission(450, 10)).toBe(45);
    expect(usualCommission(333.33, 7.5)).toBe(25);
    expect(usualCommission(null, 10)).toBeNull();
    expect(usualCommission(450, null)).toBeNull();
  });
});
