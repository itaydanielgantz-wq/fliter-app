// The stage of an open fault. It is worked out from the facts, so every step (cost, approval, vendor, visit, a new
// limit on the apartment) lands on the right status in one place.
import { needsOwnerApproval } from "./flags";
import type { TicketStatus } from "./status";

export type StageFacts = {
  estimatedCost: number | null;
  /** The apartment's approval limit. */
  limit: number;
  approved: boolean;
  vendorId: string | null;
  scheduledAt: string | null;
};

export function openStage(f: StageFacts): Exclude<TicketStatus, "closed"> {
  if (!f.approved && needsOwnerApproval(f.estimatedCost, f.limit)) return "awaiting_owner";
  if (f.scheduledAt) return "scheduled";
  return f.vendorId ? "with_vendor" : "new";
}

/** The owner approved a cost: a higher one needs a new approval. */
export function approvalStillHolds(approvedCost: number | null, newCost: number): boolean {
  return approvedCost !== null && newCost <= approvedCost;
}

export const NEGLECTED_DAYS = 7;

/**
 * "לא טופלה שבוע": an open fault where nothing happened for 7 days. `lastEventAt` is the newest line on its timeline.
 * A visit counts too: until it takes place, and for a week after it, the fault is being handled.
 */
export function isNeglected(
  t: { status: string; created_at: string; scheduled_at: string | null },
  lastEventAt: string | null,
  now: Date,
): boolean {
  if (t.status === "closed") return false;
  const last = Math.max(...[t.created_at, lastEventAt, t.scheduled_at].filter((x): x is string => x !== null).map((x) => Date.parse(x)));
  return now.getTime() - last >= NEGLECTED_DAYS * 86_400_000;
}
