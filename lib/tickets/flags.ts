// Flags and numbers for a fault (ticket): recurring, owner approval, days open, profit.
import { daysBetween, todayInIsrael } from "@/lib/leases/reminders";
import type { Payer } from "./format";

const DAY_MS = 86_400_000;
export const RECURRING_WINDOW_DAYS = 90;
export const RECURRING_MIN_EARLIER = 2;

type TicketRef = { id?: string; category: string; created_at: string };

/**
 * A recurring fault: 2 or more OTHER tickets on the same property (the caller passes that property's
 * tickets as `history`) in the same category, opened in the 90 days before this one. The window is
 * inclusive: exactly 90×24 hours before still counts, a moment more does not. The ticket itself (same id)
 * and tickets opened after it are ignored.
 */
export function isRecurring(ticket: TicketRef, history: TicketRef[]): boolean {
  const at = Date.parse(ticket.created_at);
  const earliest = at - RECURRING_WINDOW_DAYS * DAY_MS;
  const earlier = history.filter((h) => {
    if (ticket.id !== undefined && h.id === ticket.id) return false;
    if (h.category !== ticket.category) return false;
    const t = Date.parse(h.created_at);
    return t >= earliest && t <= at;
  });
  return earlier.length >= RECURRING_MIN_EARLIER;
}

/**
 * The recurring faults right now, most frequent first: for each apartment and category, its last fault when that one is
 * recurring and was opened in the last 90 days. `count` includes it. `tickets` should reach 180 days back.
 */
export function recurringFaults<T extends TicketRef & { property_id: string }>(tickets: T[], now: Date): { last: T; count: number }[] {
  const groups = new Map<string, T[]>();
  for (const t of tickets) {
    const key = `${t.property_id}|${t.category}`;
    groups.set(key, [...(groups.get(key) ?? []), t]);
  }
  const windowMs = RECURRING_WINDOW_DAYS * DAY_MS;
  return [...groups.values()]
    .map((group) => {
      const last = group.reduce((a, b) => (Date.parse(b.created_at) > Date.parse(a.created_at) ? b : a));
      return { last, count: group.filter((t) => Date.parse(last.created_at) - Date.parse(t.created_at) <= windowMs).length };
    })
    .filter(({ last, count }) => count > RECURRING_MIN_EARLIER && now.getTime() - Date.parse(last.created_at) <= windowMs)
    .sort((a, b) => b.count - a.count || Date.parse(b.last.created_at) - Date.parse(a.last.created_at));
}

/** The owner must approve when the estimate is above their limit (at the limit is fine). No estimate: no. */
export function needsOwnerApproval(estimatedCost: number | null, limit: number): boolean {
  if (estimatedCost === null || !Number.isFinite(estimatedCost)) return false;
  return estimatedCost > limit;
}

/** Whole calendar days from `createdAt` to `now`, both taken as dates in Israel. */
export function daysOpen(createdAt: string, now: string): number {
  return Math.max(0, daysBetween(todayInIsrael(new Date(createdAt)), todayInIsrael(new Date(now))));
}

const cents = (n: number) => Math.round(n * 100) / 100;

/**
 * What Fliter earns on a fault: the owner charge minus the vendor cost, plus the vendor's commission. With no owner
 * charge (the owner or tenant paid the vendor directly) it is the commission alone; a charge of 0 means the same unless
 * Fliter pays the vendor. Null when there is neither.
 */
export function profit(
  charge: number | null,
  vendorCost: number | null,
  commission: number | null = null,
  payer: Payer | null = null,
): number | null {
  const paidDirectly = charge === 0 && (payer === "owner" || payer === "tenant");
  const ownerCharge = paidDirectly ? null : charge;
  if (ownerCharge !== null && vendorCost !== null) {
    if (!Number.isFinite(ownerCharge) || !Number.isFinite(vendorCost)) return null;
    return cents(ownerCharge - vendorCost + (commission ?? 0));
  }
  return ownerCharge === null && commission !== null ? cents(commission) : null;
}

/** The vendor's usual commission on this cost, or null when one of the two is not known. */
export function usualCommission(vendorCost: number | null, percent: number | null): number | null {
  return vendorCost === null || percent === null ? null : cents((vendorCost * percent) / 100);
}
