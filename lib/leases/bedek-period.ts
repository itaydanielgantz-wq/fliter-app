import { addDays } from "./reminders";

/** The warranty as the contract writes it; "" and 0 for what is not written. */
export type BedekRead = { start: string; end: string; months: number; contractorName: string; contractorPhone: string };
export type BedekFields = {
  bedekStart: string | null;
  bedekEnd: string | null;
  bedekMonths?: number;
  bedekContractorName: string | null;
  bedekContractorPhone: string | null;
};

const date = (v: string) => (/^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v)) ? v : null);

/** The last day of a warranty of `months` months that starts on `start`: a year from 1.6.2026 ends on 31.5.2027. */
function lastDay(start: string, months: number): string | null {
  if (!Number.isInteger(months) || months <= 0 || months > 240) return null;
  const [y, m, d] = start.split("-").map(Number);
  const daysInMonth = new Date(Date.UTC(y, m + months, 0)).getUTCDate();
  // A start day the last month doesn't have (31.8 + 6 months): the warranty ends with that month.
  if (d > daysInMonth) return new Date(Date.UTC(y, m - 1 + months, daysInMonth)).toISOString().slice(0, 10);
  return addDays(new Date(Date.UTC(y, m - 1 + months, d)).toISOString().slice(0, 10), -1);
}

/**
 * The warranty's fields for the review form. A last day written in the contract wins; otherwise it is worked out from
 * the first day and the length, and `bedekMonths` says so. Nothing when the contract doesn't mention a warranty.
 */
export function bedekFields(read: BedekRead | null | undefined): BedekFields | null {
  if (!read) return null;
  const start = date(read.start);
  const written = date(read.end);
  const end = written ?? (start ? lastDay(start, read.months) : null);
  return {
    bedekStart: start,
    bedekEnd: end,
    ...(end && !written ? { bedekMonths: read.months } : null),
    bedekContractorName: read.contractorName.trim() || null,
    bedekContractorPhone: read.contractorPhone.trim() || null,
  };
}
