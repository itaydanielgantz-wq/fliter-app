// "לטפל היום" as one list of actions, the most pressing first. Pure, so it is unit-tested.
//   urgent:  urgent faults, new faults untouched for 24 hours, tasks whose day has passed, leases that have ended.
//   today:   the diary and the visits, by the hour.
//   waiting: owner approvals, new faults, faults nobody touched for a week, leases whose renewal isn't settled.
// Each fault appears once, in the first place that fits it.
import type { DiaryEntry } from "@/lib/diary/entries";
import { todayInIsrael } from "@/lib/leases/reminders";
import { isoToIsraelLocal } from "@/lib/tickets/israel-time";
import type { Attention } from "./attention";

/** Leases to renew that show in the list; the rest are counted, and their tile lists them all. */
export const MAX_LEASE_ROWS = 3;

type TodoFault = { id: string; status: string; urgency: string | null; created_at: string; scheduled_at: string | null };
export type FaultReason = "urgent" | "stale" | "visit" | "owner" | "new" | "neglected";

export type Todo<F, L, E> =
  | { kind: "fault"; why: FaultReason; fault: F; /** The visit's hour, HH:mm. */ at?: string }
  | { kind: "entry"; entry: E }
  | { kind: "ended"; lease: L; days: number }
  | { kind: "renewal"; lease: L; daysLeft: number; reason: string };

export type TodoList<F, L, E> = {
  urgent: Todo<F, L, E>[];
  today: Todo<F, L, E>[];
  waiting: Todo<F, L, E>[];
  moreLeases: number;
  /** Everything above, the leases that are only counted included. */
  count: number;
};

export function todoList<F extends TodoFault, L, E extends DiaryEntry>({
  faults,
  attention,
  ended,
  diary,
  today,
}: {
  /** The open faults. */
  faults: F[];
  attention: Attention<F, L>[];
  ended: { lease: L; days: number }[];
  diary: { overdue: E[]; today: E[] };
  today: string;
}): TodoList<F, L, E> {
  const oldest = [...faults].sort((a, b) => a.created_at.localeCompare(b.created_at));
  const seen = new Set<string>();
  const take = (why: FaultReason, list: F[]) =>
    list
      .filter((f) => !seen.has(f.id))
      .map((fault) => {
        seen.add(fault.id);
        return { kind: "fault" as const, why, fault };
      });
  const flagged = (kind: "stale" | "owner" | "neglected") => attention.flatMap((a) => (a.kind === kind ? [a.fault] : []));

  // The order of these calls is what decides where a fault with two reasons goes.
  const urgentFaults = take("urgent", oldest.filter((f) => f.urgency === "urgent"));
  const stale = take("stale", flagged("stale"));
  const visits = take(
    "visit",
    oldest.filter((f) => f.scheduled_at && todayInIsrael(new Date(f.scheduled_at)) === today),
  ).map((v) => ({ ...v, at: isoToIsraelLocal(v.fault.scheduled_at!).slice(11) }));
  const owners = take("owner", flagged("owner"));
  const fresh = take("new", oldest.filter((f) => f.status === "new"));
  const neglected = take("neglected", flagged("neglected"));
  const renewals = attention.flatMap((a) =>
    a.kind === "renewal" ? [{ kind: "renewal" as const, lease: a.lease, daysLeft: a.daysLeft, reason: a.reason }] : [],
  );

  const entry = (e: E) => ({ kind: "entry" as const, entry: e });
  const urgent = [...urgentFaults, ...stale, ...diary.overdue.map(entry), ...ended.map((e) => ({ kind: "ended" as const, ...e }))];
  const byHour = [
    ...diary.today.map((e) => ({ at: e.due_time?.slice(0, 5) ?? "99", row: entry(e) as Todo<F, L, E> })),
    ...visits.map((v) => ({ at: v.at, row: v as Todo<F, L, E> })),
  ]
    .sort((a, b) => a.at.localeCompare(b.at))
    .map((x) => x.row);
  const waiting = [...owners, ...fresh, ...neglected, ...renewals.slice(0, MAX_LEASE_ROWS)];
  const moreLeases = Math.max(0, renewals.length - MAX_LEASE_ROWS);
  return { urgent, today: byHour, waiting, moreLeases, count: urgent.length + byHour.length + waiting.length + moreLeases };
}
