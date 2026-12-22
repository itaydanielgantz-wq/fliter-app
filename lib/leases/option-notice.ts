import { addDays } from "./reminders";

/** How long before the end of the lease notice of using the option must be given, as the contract words it. */
export type NoticePeriod = { amount: number; unit: "days" | "weeks" | "months" };

const DAYS_IN = { days: 1, weeks: 7, months: 31 } as const;
const DATE = /^\d{4}-\d{2}-\d{2}$/;

/** `date` minus whole calendar months; a day the target month doesn't have becomes its last day. */
function subtractMonths(date: string, months: number): string {
  const [y, m, d] = date.split("-").map(Number);
  const lastDay = new Date(Date.UTC(y, m - months, 0)).getUTCDate();
  return new Date(Date.UTC(y, m - 1 - months, Math.min(d, lastDay))).toISOString().slice(0, 10);
}

/**
 * The last date to give notice: "60 days before the end" of a lease that ends 2028-01-31 is 2027-12-02.
 * null when there is nothing sure to count from (no valid end date, or a period that makes no sense).
 */
export function optionNoticeDate(endDate: string | null, before: NoticePeriod | null | undefined): string | null {
  if (!before || !endDate || !DATE.test(endDate) || Number.isNaN(Date.parse(endDate))) return null;
  const { amount, unit } = before;
  if (!Number.isInteger(amount) || amount <= 0 || amount * DAYS_IN[unit] > 366) return null;
  if (unit === "months") return subtractMonths(endDate, amount);
  return addDays(endDate, -amount * DAYS_IN[unit]);
}

const UNITS = {
  days: { one: "יום אחד", many: "ימים" },
  weeks: { one: "שבוע", many: "שבועות" },
  months: { one: "חודש", many: "חודשים" },
} as const;

/** "60 יום לפני סוף השכירות", for the note under a date we worked out ourselves. */
export function noticePeriodText({ amount, unit }: NoticePeriod): string {
  const words = UNITS[unit];
  // Hebrew counts days above ten in the singular: "7 ימים", "60 יום".
  const text = amount === 1 ? words.one : `${amount} ${unit === "days" && amount > 10 ? "יום" : words.many}`;
  return `${text} לפני סוף השכירות`;
}
