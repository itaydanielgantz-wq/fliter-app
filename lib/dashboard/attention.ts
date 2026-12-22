// The dashboard tiles' red light and urgent list: the few things on the dashboard that should not wait. Pure, so it is unit-tested.
//   1. A new fault nobody has touched for 24 hours (still "new": no vendor yet).
//   2. A fault over the apartment's approval limit, waiting for the owner.
//   3. A fault nobody touched for a week (lib/tickets/stage.ts).
//   4. A lease at 90/60 days whose renewal isn't settled (lib/leases/renewal.ts).

import { leaseReminders } from "@/lib/leases/reminders";
import { renewalAttention, type RenewalStatus } from "@/lib/leases/renewal";

export const STALE_FAULT_HOURS = 24;

export type AttentionFault = { id: string; status: string; created_at: string };
export type AttentionLease = {
  id: string;
  end_date: string | null;
  option_notice_date: string | null;
  status: string;
  renewal_status: RenewalStatus | null;
};

export type Attention<F, L> =
  | { kind: "stale"; fault: F; hours: number }
  | { kind: "owner"; fault: F }
  | { kind: "neglected"; fault: F }
  | { kind: "renewal"; lease: L; daysLeft: number; reason: string };

/** Whole hours from `iso` to `now`. */
export function hoursSince(iso: string, now: Date): number {
  return Math.floor((now.getTime() - new Date(iso).getTime()) / 3_600_000);
}

export function isStaleNewFault(t: AttentionFault, now: Date): boolean {
  return t.status === "new" && hoursSince(t.created_at, now) >= STALE_FAULT_HOURS;
}

/**
 * The attention list, in this order: stale new faults (oldest first), faults waiting for the owner,
 * faults nobody touched for a week, then leases (soonest end first). A fault appears once.
 */
export function attentionItems<F extends AttentionFault, L extends AttentionLease>(
  faults: F[],
  waitingForOwner: F[],
  leases: L[],
  today: string,
  now: Date,
  neglected: F[] = [],
): Attention<F, L>[] {
  const out: Attention<F, L>[] = [];
  const seen = new Set<string>();
  [...faults]
    .filter((t) => isStaleNewFault(t, now))
    .sort((a, b) => a.created_at.localeCompare(b.created_at))
    .forEach((t) => {
      seen.add(t.id);
      out.push({ kind: "stale", fault: t, hours: hoursSince(t.created_at, now) });
    });
  waitingForOwner.forEach((t) => {
    if (seen.has(t.id)) return;
    seen.add(t.id);
    out.push({ kind: "owner", fault: t });
  });
  neglected.forEach((t) => {
    if (seen.has(t.id)) return;
    seen.add(t.id);
    out.push({ kind: "neglected", fault: t });
  });
  leases
    .map((l) => {
      const end = leaseReminders(l, today).find((r) => r.kind === "end90" || r.kind === "end60");
      const reason = end ? renewalAttention(end.daysLeft, l.renewal_status) : null;
      return end && reason ? { kind: "renewal" as const, lease: l, daysLeft: end.daysLeft, reason } : null;
    })
    .filter((x): x is NonNullable<typeof x> => x !== null)
    .sort((a, b) => a.daysLeft - b.daysLeft)
    .forEach((x) => out.push(x));
  return out;
}
