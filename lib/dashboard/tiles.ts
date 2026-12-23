// What the three dashboard tiles say under their title, and the vacant list. Pure, so it is unit-tested.
import { daysBetween, END_REMINDER_DAYS } from "@/lib/leases/reminders";
import { daysOpen } from "@/lib/tickets/flags";
import { formatShekels, toMoney } from "@/lib/tickets/format";
import { TICKET_STATUSES, type TicketStatus } from "@/lib/tickets/status";

/** Days in words: "מהיום", "יום אחד", "יומיים", "3 ימים", "21 יום". */
export function countLabel(days: number): string {
  if (days <= 0) return "מהיום";
  if (days === 1) return "יום אחד";
  if (days === 2) return "יומיים";
  return days <= 10 ? `${days} ימים` : `${days} יום`;
}

type Fault = { created_at: string; status: string };

export function faultsDetail(open: Fault[], now: Date): string {
  if (open.length === 0) return "אין תקלות פתוחות";
  return `הישנה ביותר: ${countLabel(Math.max(...open.map((t) => daysOpen(t.created_at, now.toISOString()))))}`;
}

/** How many open faults stand in each status, in the order of the work. */
export function faultCounts(open: Fault[]): { status: TicketStatus; count: number }[] {
  return TICKET_STATUSES.map((status) => ({ status, count: open.filter((t) => t.status === status).length })).filter((s) => s.count > 0);
}

/** Active leases whose last day has passed: nobody renewed or ended them. The longest first. */
export function endedLeases<L extends { status: string; end_date: string | null }>(leases: L[], today: string): { lease: L; days: number }[] {
  return leases
    .filter((l) => l.status === "active" && l.end_date !== null && l.end_date < today)
    .map((lease) => ({ lease, days: daysBetween(lease.end_date!, today) }))
    .sort((a, b) => b.days - a.days);
}

/** `daysLeft`: the days to each lease end that is coming; `ended`: how many have passed. */
export function endingDetail(daysLeft: number[], ended: number): string {
  if (ended > 0) return ended === 1 ? "חוזה אחד כבר הסתיים" : `${ended} חוזים כבר הסתיימו`;
  if (daysLeft.length === 0) return `ב-${END_REMINDER_DAYS} הימים הקרובים`;
  const next = Math.min(...daysLeft);
  return `הקרוב ביותר: ${next === 0 ? "היום" : next === 1 ? "מחר" : `בעוד ${countLabel(next)}`}`;
}

/** The sheet kept sale prices in the same column: an amount this high is one, never a month's rent. */
const SALE_PRICE_FROM = 100_000;

export function monthlyRent(asking: number | string | null): number | null {
  const n = toMoney(asking);
  return n !== null && n > 0 && n < SALE_PRICE_FROM ? n : null;
}

type VacantProperty = { id: string; status: string; asking_price: number | string | null; vacant_since: string | null };
type PastLease = { property_id: string; rent: number | string | null; end_date: string | null };
export type Vacancies<P> = {
  /** `days`: how long it stands empty, `rent`: the asked rent, or the last one. Null when not known. */
  rows: { property: P; days: number | null; rent: number | null }[];
  /** The known rents together, per month, and how many apartments that is. */
  total: number;
  priced: number;
};

/** The vacant apartments, the longest empty first; the ones without a date last. */
export function vacancies<P extends VacantProperty>(properties: P[], leases: PastLease[], today: string): Vacancies<P> {
  const rows = properties
    .filter((p) => p.status === "vacant")
    .map((property) => {
      const last = leases
        .filter((l) => l.property_id === property.id && l.rent !== null)
        .sort((a, b) => (b.end_date ?? "9999").localeCompare(a.end_date ?? "9999"))[0];
      return {
        property,
        days: property.vacant_since ? Math.max(0, daysBetween(property.vacant_since, today)) : null,
        rent: monthlyRent(property.asking_price) ?? (last ? monthlyRent(last.rent) : null),
      };
    })
    .sort((a, b) => (b.days ?? -1) - (a.days ?? -1));
  const rents = rows.flatMap((r) => (r.rent === null ? [] : [r.rent]));
  return { rows, total: rents.reduce((s, n) => s + n, 0), priced: rents.length };
}

export function vacantDetail({ rows, total, priced }: { rows: unknown[]; total: number; priced: number }): string {
  if (rows.length === 0) return "כל הדירות מושכרות";
  if (priced === 0) return "חסר שכר מבוקש";
  const amount = `ריק: ${formatShekels(total)} בחודש`;
  return priced === rows.length ? amount : `${amount} (${priced} מ-${rows.length})`;
}

/** What the amount on Tal's screen is based on. */
export function vacantBasis({ rows, priced }: { rows: unknown[]; priced: number }): string {
  if (priced === 0) return "עוד לא הוזן שכר מבוקש לאף דירה פנויה";
  if (rows.length === 1) return "לפי הדירה הפנויה היחידה";
  return priced === rows.length ? `לפי כל ${rows.length} הדירות הפנויות` : `לפי ${priced} מתוך ${rows.length} דירות פנויות`;
}
