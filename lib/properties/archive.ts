import { todayInIsrael } from "@/lib/leases/reminders";

// An archived apartment is kept seven years from the end of the year it was archived in, as the bookkeeping rules count
// (Itay, 2.1.2027: seven years, then a reminder). Nothing is ever deleted by itself.
const KEEP_YEARS = 7;

/** The first day after that, YYYY-MM-DD. */
export function keepUntil(archivedAt: string): string {
  return `${Number(todayInIsrael(new Date(archivedAt)).slice(0, 4)) + KEEP_YEARS + 1}-01-01`;
}

/** Apartments archived before this moment have been kept long enough. 1 January is always winter time in Israel. */
export function overdueBefore(today: string): string {
  return `${Number(today.slice(0, 4)) - KEEP_YEARS}-01-01T00:00:00+02:00`;
}
