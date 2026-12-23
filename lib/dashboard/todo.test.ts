import { describe, expect, it } from "vitest";
import type { DiaryEntry } from "@/lib/diary/entries";
import { attentionItems } from "./attention";
import { MAX_LEASE_ROWS, todoList } from "./todo";

const TODAY = "2026-12-23";
const NOW = new Date("2026-12-23T08:00:00Z");
const ago = (days: number) => new Date(NOW.getTime() - days * 86_400_000).toISOString();

type F = { id: string; status: string; urgency: string | null; created_at: string; scheduled_at: string | null };
const fault = (id: string, status: string, days: number, more: Partial<F> = {}): F => ({ id, status, urgency: null, created_at: ago(days), scheduled_at: null, ...more });
const lease = (id: string, end_date: string) => ({ id, end_date, option_notice_date: null, status: "active", renewal_status: null });
const entry = (id: string, due_date: string | null, due_time: string | null = null) => ({ id, kind: "task" as const, due_date, due_time });

type In = { faults?: F[]; neglected?: F[]; leases?: ReturnType<typeof lease>[]; overdue?: DiaryEntry[]; today?: DiaryEntry[]; ended?: { lease: ReturnType<typeof lease>; days: number }[] };
function build({ faults = [], neglected = [], leases = [], overdue = [], today = [], ended = [] }: In) {
  const attention = attentionItems(faults, faults.filter((f) => f.status === "awaiting_owner"), leases, TODAY, NOW, neglected);
  return todoList({ faults, attention, ended, diary: { overdue, today }, today: TODAY });
}
const ids = (rows: ReturnType<typeof build>["urgent"]) =>
  rows.map((r) => (r.kind === "fault" ? `${r.why}:${(r.fault as F).id}` : r.kind === "entry" ? `entry:${(r.entry as unknown as { id: string }).id}` : `${r.kind}:${r.lease.id}`));

describe("todoList", () => {
  it("is empty when nothing waits", () => {
    expect(build({})).toEqual({ urgent: [], today: [], waiting: [], moreLeases: 0, count: 0 });
  });

  it("puts what can't wait first: urgent faults, new ones untouched for a day, late tasks, leases that have ended", () => {
    const list = build({
      faults: [fault("old", "new", 3), fault("urgent", "with_vendor", 1, { urgency: "urgent" })],
      overdue: [entry("late", "2026-12-20")],
      ended: [{ lease: lease("over", "2026-12-01"), days: 22 }],
    });
    expect(ids(list.urgent)).toEqual(["urgent:urgent", "stale:old", "entry:late", "ended:over"]);
    expect(list.count).toBe(4);
  });

  it("orders today by the hour, visits and diary together, without an hour last", () => {
    const list = build({
      faults: [fault("visit", "scheduled", 2, { scheduled_at: "2026-12-23T10:00:00Z" }), fault("tomorrow", "scheduled", 2, { scheduled_at: "2026-12-24T10:00:00Z" })],
      today: [entry("nine", TODAY, "09:00:00"), entry("none", TODAY), entry("late", TODAY, "18:00:00")],
    });
    expect(ids(list.today)).toEqual(["entry:nine", "visit:visit", "entry:late", "entry:none"]);
    expect(list.today[1]).toMatchObject({ at: "12:00" });
    expect(list.count).toBe(4);
  });

  it("then what waits for a step: owners, new faults, forgotten faults, leases to renew", () => {
    const quiet = fault("quiet", "with_vendor", 9);
    const list = build({
      faults: [fault("fresh", "new", 0.1), fault("owner", "awaiting_owner", 2), quiet, fault("moving", "with_vendor", 1)],
      neglected: [quiet],
      leases: [lease("soon", "2027-01-20")],
    });
    expect(ids(list.waiting)).toEqual(["owner:owner", "new:fresh", "neglected:quiet", "renewal:soon"]);
    expect(list.waiting.at(-1)).toMatchObject({ daysLeft: 28 });
  });

  it("shows a fault once, at its most pressing", () => {
    const f = fault("both", "awaiting_owner", 9, { urgency: "urgent", scheduled_at: "2026-12-23T10:00:00Z" });
    const list = build({ faults: [f], neglected: [f] });
    expect([...ids(list.urgent), ...ids(list.today), ...ids(list.waiting)]).toEqual(["urgent:both"]);
  });

  it("keeps the soonest leases and counts the rest", () => {
    const leases = [40, 10, 30, 20, 50].map((d) => lease(`l${d}`, new Date(Date.parse(TODAY) + d * 86_400_000).toISOString().slice(0, 10)));
    const list = build({ leases });
    expect(ids(list.waiting)).toEqual(["renewal:l10", "renewal:l20", "renewal:l30"]);
    expect(MAX_LEASE_ROWS).toBe(3);
    expect(list.moreLeases).toBe(2);
    expect(list.count).toBe(5);
  });
});
