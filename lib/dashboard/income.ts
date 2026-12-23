// The income card: a bar for each month that was recorded (migration 0017), and what this month's amount is made of.
// Nothing is worked out backwards: the leases don't keep their old rents. Pure, so it is unit-tested.
import { toMoney } from "@/lib/tickets/format";
import { leaseCovers, type LeaseForIncome } from "./portfolio";

type Amount = number | string | null;
/** `total` is null when nothing was recorded: a month to come, or one nobody opened the dashboard in. */
export type IncomeMonth = { month: string; total: number | null; current: boolean };

const MAX_MONTHS = 12;
const MIN_MONTHS = 6;

function shift(month: string, by: number): string {
  return new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)) - 1 + by, 1)).toISOString().slice(0, 7);
}

/** From the first recorded month to this one, with empty months after it until there are six. `since`: the first one, when it has passed. */
export function incomeMonths(
  saved: { month: string; total: Amount }[],
  income: number,
  today: string,
): { months: IncomeMonth[]; since: string | null } {
  const now = today.slice(0, 7);
  const oldest = shift(now, 1 - MAX_MONTHS);
  const past = new Map(saved.map((s) => [s.month.slice(0, 7), toMoney(s.total)] as const).filter(([m]) => m >= oldest && m < now));
  const since = [...past.keys()].sort()[0] ?? null;
  const months: IncomeMonth[] = [];
  for (let month = since ?? now; month <= now || months.length < MIN_MONTHS; month = shift(month, 1)) {
    const current = month === now;
    months.push({ month, total: current ? income : (past.get(month) ?? null), current });
  }
  return { months, since };
}

export type IncomeChange = { property_id: string; from: number | null; to: number | null };
type Part = { count: number; total: number };
export type IncomeBreakdown = {
  active: number;
  counted: Part;
  /** Active leases whose last day has passed, and ones that have not started: not in the amount. */
  ended: Part;
  future: Part;
  noRent: number;
  /** Against last month: added, then dropped, then changed. Null when last month was not recorded. */
  changes: IncomeChange[] | null;
};

const round = (n: number) => Math.round(n * 100) / 100;

export function incomeBreakdown(leases: LeaseForIncome[], today: string, lastMonth: { property_id: string; rent: Amount }[]): IncomeBreakdown {
  const active = leases.filter((l) => l.status === "active");
  const rentOf = (l: LeaseForIncome) => Math.max(0, toMoney(l.rent) ?? 0);
  const priced = active.filter((l) => rentOf(l) > 0);
  const counted = priced.filter((l) => leaseCovers(l, today));
  const part = (list: LeaseForIncome[]): Part => ({ count: list.length, total: round(list.reduce((s, l) => s + rentOf(l), 0)) });

  let changes: IncomeChange[] | null = null;
  if (lastMonth.length > 0) {
    const before = new Map(lastMonth.map((r) => [r.property_id, toMoney(r.rent) ?? 0]));
    const now = new Map<string, number>();
    for (const l of counted) now.set(l.property_id, round((now.get(l.property_id) ?? 0) + rentOf(l)));
    const all = [...new Set([...now.keys(), ...before.keys()])].map((property_id) => ({
      property_id,
      from: before.get(property_id) ?? null,
      to: now.get(property_id) ?? null,
    }));
    changes = [
      ...all.filter((c) => c.from === null),
      ...all.filter((c) => c.to === null),
      ...all.filter((c) => c.from !== null && c.to !== null && c.from !== c.to),
    ];
  }
  return {
    active: active.length,
    counted: part(counted),
    ended: part(priced.filter((l) => l.end_date !== null && l.end_date < today)),
    future: part(priced.filter((l) => l.start_date !== null && l.start_date > today)),
    noRent: active.length - priced.length,
    changes,
  };
}
