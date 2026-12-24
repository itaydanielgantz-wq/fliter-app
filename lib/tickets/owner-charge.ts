// Closing a fault: is the owner about to be charged more than he agreed to? Shared by the close form (which asks first)
// and the server action (which refuses without that answer).
import { needsOwnerApproval } from "./flags";
import { formatShekels, type Payer } from "./format";
import { approvalStillHolds } from "./stage";

export type CloseFacts = {
  payer: Payer | null;
  vendorCost: number | null;
  ownerCharge: number | null;
  /** The apartment's approval limit. */
  limit: number;
  /** The estimate on the fault. An approval covers it, but he may have approved more: a lowered estimate keeps it. */
  estimatedCost: number | null;
  approved: boolean;
};
/** `approvedCost`: the estimate his approval is recorded with, or null when he never approved. */
export type UnapprovedCharge = { amount: number; approvedCost: number | null };

/**
 * What the owner would pay without having approved it, or null when all is well. He pays the owner charge, or the
 * vendor cost when he pays the vendor directly (the charge is then empty or 0). Up to the apartment's limit, or to the cost he approved, is fine.
 */
export function unapprovedCharge(f: CloseFacts): UnapprovedCharge | null {
  const amount = f.payer === "owner" ? f.ownerCharge || f.vendorCost : f.ownerCharge;
  if (amount === null || !needsOwnerApproval(amount, f.limit)) return null;
  const approvedCost = f.approved ? f.estimatedCost : null;
  return approvalStillHolds(approvedCost, amount) ? null : { amount, approvedCost };
}

/** The amount and its ₪ stay on one line. */
const money = (n: number) => formatShekels(n).replaceAll(" ", "\u00a0");

export function unapprovedChargeText({ amount, approvedCost }: UnapprovedCharge, limit: number): string {
  return approvedCost === null
    ? `בעל הדירה עוד לא אישר. הוא משלם ${money(amount)}, מעל סף האישור של הדירה (${money(limit)}).`
    : `בעל הדירה משלם ${money(amount)}, יותר מההערכה שרשומה עם האישור שלו (${money(approvedCost)}).`;
}

/** The timeline line for closing. It says "without approval" only when none is recorded. */
export function closedEventText(unapproved: UnapprovedCharge | null, vendorCost: number): string {
  const how = !unapproved
    ? "נסגרה"
    : unapproved.approvedCost === null
      ? `נסגרה בלי אישור בעל הדירה על ${formatShekels(unapproved.amount)}`
      : `נסגרה בחיוב של ${formatShekels(unapproved.amount)}, מעל ההערכה שרשומה עם האישור (${formatShekels(unapproved.approvedCost)})`;
  return `${how}. עלות הספק ${formatShekels(vendorCost)}`;
}
