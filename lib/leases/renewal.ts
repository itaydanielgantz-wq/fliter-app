// Where a lease renewal stands, and when it needs Li now. The status lives on the lease (migration 0004);
// null means nobody asked the tenant yet. Nothing is sent from the app: the message opens in WhatsApp.

import { END_REMINDER_DAYS, END_URGENT_DAYS } from "./reminders";

export const RENEWAL_STATUSES = ["asked", "renewing", "not_renewing", "signed"] as const;
export type RenewalStatus = (typeof RENEWAL_STATUSES)[number];

/** The statuses Li picks by hand ("asked" is recorded when the WhatsApp message is opened). */
export const RENEWAL_CHOICES = ["renewing", "not_renewing", "signed"] as const;
export type RenewalChoice = (typeof RENEWAL_CHOICES)[number];

export const RENEWAL_LABELS: Record<RenewalStatus, string> = {
  asked: "נשלחה הודעה לשוכר",
  renewing: "מחדשים",
  not_renewing: "לא מחדשים",
  signed: "החידוש נחתם",
};

export function isRenewalStatus(v: unknown): v is RenewalStatus {
  return typeof v === "string" && (RENEWAL_STATUSES as readonly string[]).includes(v);
}

export function isRenewalChoice(v: unknown): v is RenewalChoice {
  return typeof v === "string" && (RENEWAL_CHOICES as readonly string[]).includes(v);
}

/**
 * Why a lease that ends in `daysLeft` days needs Li now, or null when it doesn't. The days themselves are shown
 * next to it (the real number, never "90" or "60").
 * - 61-90 days: only while nobody asked the tenant.
 * - 0-60 days: until the tenant has answered "not renewing" or the renewal is signed.
 */
export function renewalAttention(daysLeft: number, status: RenewalStatus | null): string | null {
  if (daysLeft < 0 || daysLeft > END_REMINDER_DAYS) return null;
  if (status === "signed" || status === "not_renewing") return null;
  if (daysLeft <= END_URGENT_DAYS) {
    if (status === null) return "עוד לא פנו לשוכר";
    return status === "renewing" ? "החידוש עוד לא נחתם" : "אין תשובה מהשוכר";
  }
  return status === null ? "עוד לא פנו לשוכר" : null;
}
