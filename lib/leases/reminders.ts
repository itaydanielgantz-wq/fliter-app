// Lease reminders (90 and 60 days before the end, option notice) and the bedek period check.
// Dates are `YYYY-MM-DD` strings (Postgres `date`). Day differences are counted in calendar days by
// parsing both dates as UTC midnight, so the server's time zone and DST never shift the count.

export type Reminder = {
  /** end90: 61-90 days to the end; end60: 0-60 days to the end (the renewal must be settled now). */
  kind: "end90" | "end60" | "option";
  dueDate: string;
  /** Days from today to dueDate. Negative only for an option notice date that has passed (up to 7 days). */
  daysLeft: number;
  /** true when the option notice date has passed ("עבר"). */
  overdue?: boolean;
};

export type LeaseForReminders = { end_date: string | null; option_notice_date: string | null; status: string };

const DAY_MS = 86_400_000;
const DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

function toUtcMs(date: string): number {
  const m = DATE_RE.exec(date.slice(0, 10));
  if (!m) throw new Error(`Not a YYYY-MM-DD date: ${date}`);
  return Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
}

/** Calendar days from `from` to `to` (negative when `to` is earlier). */
export function daysBetween(from: string, to: string): number {
  return Math.round((toUtcMs(to) - toUtcMs(from)) / DAY_MS);
}

/** `date` plus `days` calendar days, as YYYY-MM-DD. */
export function addDays(date: string, days: number): string {
  return new Date(toUtcMs(date) + days * DAY_MS).toISOString().slice(0, 10);
}

/** Today's date in Israel (the business runs on Israel time), as YYYY-MM-DD. */
export function todayInIsrael(now: Date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Jerusalem",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
}

/** Lease-end reminders start 90 days before the end and turn urgent at 60 (Phase 1 decision, 10.12.2026). */
export const END_REMINDER_DAYS = 90;
export const END_URGENT_DAYS = 60;
export const OPTION_REMINDER_DAYS = 30;
export const OPTION_OVERDUE_DAYS = 7;

/**
 * The reminders that apply to a lease today (the end reminder first, then option). Ended leases have none.
 * - end90: 61 ≤ days to the end date ≤ 90; end60: 0 ≤ days ≤ 60.
 * - option: 0 ≤ days to the notice date ≤ 30, or up to 7 days after it (negative daysLeft, overdue).
 */
export function leaseReminders(lease: LeaseForReminders, today: string): Reminder[] {
  if (lease.status !== "active") return [];
  const out: Reminder[] = [];
  if (lease.end_date) {
    const d = daysBetween(today, lease.end_date);
    if (d >= 0 && d <= END_REMINDER_DAYS) {
      out.push({ kind: d <= END_URGENT_DAYS ? "end60" : "end90", dueDate: lease.end_date, daysLeft: d });
    }
  }
  if (lease.option_notice_date) {
    const d = daysBetween(today, lease.option_notice_date);
    if (d >= 0 && d <= OPTION_REMINDER_DAYS) {
      out.push({ kind: "option", dueDate: lease.option_notice_date, daysLeft: d });
    } else if (d < 0 && d >= -OPTION_OVERDUE_DAYS) {
      out.push({ kind: "option", dueDate: lease.option_notice_date, daysLeft: d, overdue: true });
    }
  }
  return out;
}

function inDays(n: number): string {
  if (n === 0) return "היום";
  if (n === 1) return "מחר";
  return `בעוד ${n} ימים`;
}

/** The Hebrew text of a reminder, for labels on the list and the card. */
export function reminderLabel(r: Reminder): string {
  if (r.kind === "end90" || r.kind === "end60") return `החוזה מסתיים ${inDays(r.daysLeft)}`;
  if (r.overdue || r.daysLeft < 0) {
    const ago = Math.abs(r.daysLeft);
    return `מועד הודעה על אופציה עבר (${ago === 1 ? "אתמול" : `לפני ${ago} ימים`})`;
  }
  return `מועד הודעה על אופציה ${inDays(r.daysLeft)}`;
}

/** Whether `onDate` falls in the property's bedek (builder's warranty) period, both ends inclusive. Often only the last day is known: then it already runs. */
export function inBedek(
  property: { bedek_start: string | null; bedek_end: string | null },
  onDate: string,
): boolean {
  if (!property.bedek_end) return false;
  const d = toUtcMs(onDate);
  return (!property.bedek_start || d >= toUtcMs(property.bedek_start)) && d <= toUtcMs(property.bedek_end);
}
