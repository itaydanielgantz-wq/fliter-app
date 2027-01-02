// "יעד מול ביצוע" on Tal's morning screen: the month's target against what the system knows. Pure, so it is unit-tested.
// Expected rent and fees only: no collection and no invoices (client spec of 20.12.2026).
import { feeMissing, monthlyFee, type Fee } from "@/lib/properties/fee";
import { readMoney } from "@/lib/forms/money";
import { todayInIsrael } from "@/lib/leases/reminders";
import { toMoney } from "@/lib/tickets/format";

export const TARGET_LINES = [
  { key: "rent", label: "שכר דירה צפוי", hint: "מכל החוזים הפעילים" },
  { key: "management", label: "דמי ניהול", hint: "מהדירות המושכרות" },
  { key: "commission", label: "עמלות מספקים", hint: "מתקלות שנסגרו החודש" },
] as const;
export type TargetKey = (typeof TARGET_LINES)[number]["key"];

type Amount = number | string | null;
/** `month` is the first of the month, `YYYY-MM-01`. */
export type TargetRow = { month: string } & Record<TargetKey, Amount>;
export type TargetFormValues = Record<TargetKey, string>;

/** "2026-12-21" → "2026-12-01". */
export function monthStart(today: string): string {
  return `${today.slice(0, 7)}-01`;
}

/** The target for today's month. When none was set, the last earlier one still holds (`carried`). */
export function targetFor<T extends TargetRow>(rows: T[], today: string): { row: T; carried: boolean } | null {
  const month = monthStart(today);
  const row = rows.filter((r) => r.month <= month).sort((a, b) => b.month.localeCompare(a.month))[0];
  return row ? { row, carried: row.month !== month } : null;
}

const sum = (amounts: number[]) => Math.round(amounts.reduce((s, n) => s + n, 0) * 100) / 100;

/** What the system knows about this month. `feesMissing`: rented apartments whose management fee was not entered. */
export function monthActuals({
  rent,
  properties,
  closed,
  today,
}: {
  rent: number;
  /** `rent`: of the active lease, for a fee that is a percent. */
  properties: (Fee & { status: string; rent: Amount })[];
  closed: { closed_at: string | null; commission: Amount }[];
  today: string;
}): Record<TargetKey, number> & { feesMissing: number } {
  const rented = properties.filter((p) => p.status === "occupied");
  const thisMonth = closed.filter((t) => t.closed_at && monthStart(todayInIsrael(new Date(t.closed_at))) === monthStart(today));
  return {
    rent,
    management: sum(rented.map((p) => monthlyFee(p, p.rent) ?? 0)),
    commission: sum(thisMonth.map((t) => toMoney(t.commission) ?? 0)),
    feesMissing: rented.filter(feeMissing).length,
  };
}

/** How much of the target was reached, in whole percents, rounded down. Null when there is no target. */
export function percentOf(actual: number, target: number | null): number | null {
  return target ? Math.floor((actual / target) * 100) : null;
}

export function readTargetForm(
  values: TargetFormValues,
): { ok: true; fields: Record<TargetKey, number | null> } | { ok: false; message: string } {
  const fields = {} as Record<TargetKey, number | null>;
  for (const { key, label } of TARGET_LINES) {
    const n = readMoney(values[key]);
    if (n === undefined) return { ok: false, message: `כתבו את היעד של "${label}" במספרים, למשל 5000.` };
    fields[key] = n;
  }
  if (Object.values(fields).every((n) => n === null)) return { ok: false, message: "כתבו לפחות יעד אחד." };
  return { ok: true, fields };
}
