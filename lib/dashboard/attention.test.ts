import { describe, expect, it } from "vitest";
import { addDays } from "@/lib/leases/reminders";
import { attentionItems, hoursSince, isStaleNewFault } from "./attention";

const NOW = new Date("2026-12-21T12:00:00Z");
const TODAY = "2026-12-21";
const hoursAgo = (h: number) => new Date(NOW.getTime() - h * 3_600_000).toISOString();
const fault = (id: string, status: string, h: number) => ({ id, status, created_at: hoursAgo(h) });
const lease = (id: string, days: number, renewal_status: null | "asked" | "renewing" | "signed" | "not_renewing" = null) => ({
  id,
  end_date: addDays(TODAY, days),
  option_notice_date: null,
  status: "active",
  renewal_status,
});

describe("stale new faults", () => {
  it("a new fault is stale from 24 hours; a fault with a vendor never is", () => {
    expect(hoursSince(hoursAgo(25), NOW)).toBe(25);
    expect(isStaleNewFault(fault("a", "new", 23), NOW)).toBe(false);
    expect(isStaleNewFault(fault("a", "new", 24), NOW)).toBe(true);
    expect(isStaleNewFault(fault("a", "with_vendor", 100), NOW)).toBe(false);
  });
});

describe("attentionItems", () => {
  it("orders stale faults (oldest first), then owner approvals, then leases (soonest first)", () => {
    const f1 = fault("f1", "new", 30);
    const f2 = fault("f2", "new", 50);
    const f3 = fault("f3", "with_vendor", 5);
    const fresh = fault("f4", "new", 2);
    const items = attentionItems([f1, f2, f3, fresh], [f3], [lease("l90", 80), lease("l60", 40, "asked")], TODAY, NOW);
    expect(items.map((i) => (i.kind === "renewal" ? i.lease.id : i.fault.id))).toEqual(["f2", "f1", "f3", "l60", "l90"]);
    expect(items[0]).toMatchObject({ kind: "stale", hours: 50 });
    expect(items[3]).toMatchObject({ kind: "renewal", daysLeft: 40, reason: "אין תשובה מהשוכר" });
  });

  it("lists a fault once even when it is both stale and waiting for the owner", () => {
    const f = fault("f", "new", 30);
    expect(attentionItems([f], [f], [], TODAY, NOW)).toHaveLength(1);
  });

  it("a fault nobody touched for a week comes after the owner's, once", () => {
    const f1 = fault("f1", "awaiting_owner", 300);
    const f2 = fault("f2", "with_vendor", 300);
    const items = attentionItems([f1, f2], [f1], [], TODAY, NOW, [f1, f2]);
    expect(items).toEqual([{ kind: "owner", fault: f1 }, { kind: "neglected", fault: f2 }]);
  });

  it("leaves out settled renewals, leases far from the end and ended leases", () => {
    const items = attentionItems(
      [],
      [],
      [lease("a", 80, "asked"), lease("b", 30, "signed"), lease("c", 200), { ...lease("d", 30), status: "ended" }],
      TODAY,
      NOW,
    );
    expect(items).toEqual([]);
  });
});
