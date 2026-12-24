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
  /** The estimate on the fault: when `approved`, it is the cost the owner approved. */
  estimatedCost: number | null;
  approved: boolean;
};
export type UnapprovedCharge = { amount: number; approvedCost: number | null };

/**
 * What the owner would pay without having approved it, or null when all is well. He pays the owner charge, or the
 * vendor cost when he pays the vendor directly. Up to the apartment's limit, or to the cost he approved, is fine.
 */
export function unapprovedCharge(f: CloseFacts): UnapprovedCharge | null {
  const amount = f.ownerCharge ?? (f.payer === "owner" ? f.vendorCost : null);
  if (amount === null || !needsOwnerApproval(amount, f.limit)) return null;
  const approvedCost = f.approved ? f.estimatedCost : null;
  return approvalStillHolds(approvedCost, amount) ? null : { amount, approvedCost };
}

/** The amount and its ₪ stay on one line. */
const money = (n: number) => formatShekels(n).replaceAll(" ", "\u00a0");

export function unapprovedChargeText({ amount, approvedCost }: UnapprovedCharge, limit: number): string {
  return approvedCost === null
    ? `בעל הדירה עוד לא אישר. החיוב שלו הוא ${money(amount)}, מעל סף האישור של הדירה (${money(limit)}).`
    : `בעל הדירה אישר ${money(approvedCost)}, והחיוב שלו הוא ${money(amount)}.`;
}
