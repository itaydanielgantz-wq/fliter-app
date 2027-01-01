// The year's income target on the income card: what this year's months came to, and how much is left. Pure, so it is unit-tested.
import { readMoney } from "@/lib/forms/money";
import { toMoney } from "@/lib/tickets/format";
import { percentOf } from "./target";

type Amount = number | string | null;
export type YearTargetRow = { year: number; rent: Amount };
export type YearProgress = {
  year: number;
  /** The expected rent of this year's months so far, this month included. */
  made: number;
  /** All null when no target was set. `from`: the year the target was set for (it holds until a new one is set). */
  goal: number | null;
  percent: number | null;
  left: number | null;
  from: number | null;
};

const cents = (n: number) => Math.round(n * 100) / 100;

export function yearTargetFor(rows: YearTargetRow[], year: number): YearTargetRow | null {
  return rows.filter((r) => r.year <= year).sort((a, b) => b.year - a.year)[0] ?? null;
}

/** `saved`: the recorded months (migration 0017); `income`: this month's amount, as the card shows it. */
export function yearProgress(saved: { month: string; total: Amount }[], income: number, targets: YearTargetRow[], today: string): YearProgress {
  const year = Number(today.slice(0, 4));
  const past = saved.filter((m) => m.month.slice(0, 4) === today.slice(0, 4) && m.month.slice(0, 7) < today.slice(0, 7));
  const made = cents(past.reduce((s, m) => s + (toMoney(m.total) ?? 0), income));
  const row = yearTargetFor(targets, year);
  const goal = row ? toMoney(row.rent) : null;
  return {
    year,
    made,
    goal,
    percent: percentOf(made, goal),
    left: goal === null ? null : Math.max(0, cents(goal - made)),
    from: row?.year ?? null,
  };
}

export function readYearTarget(text: string): { ok: true; rent: number } | { ok: false; message: string } {
  const rent = readYearAmount(text);
  return rent ? { ok: true, rent } : { ok: false, message: "כתבו את היעד השנתי במספרים, למשל 3,000,000." };
}

/** A year of rents is more than `readMoney` allows for one amount (10 million). */
function readYearAmount(text: string): number | null {
  const clean = text.replace(/[,\s₪]/g, "");
  if (/^\d{1,9}$/.test(clean)) return Number(clean);
  return readMoney(text) ?? null;
}
