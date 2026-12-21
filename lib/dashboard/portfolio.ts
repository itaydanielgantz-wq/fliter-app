// The portfolio numbers on the morning screen: income from the leases, and how the apartments stand.
// Only figures derived from existing data (see the phase 1 decisions): no collection, no invoices.
// Dates are `YYYY-MM-DD` strings (Postgres `date`), compared as strings, which sorts correctly.

import { addDays, END_REMINDER_DAYS } from "@/lib/leases/reminders";

export type LeaseForIncome = {
  property_id: string;
  start_date: string | null;
  end_date: string | null;
  rent: number | string | null;
  status: string;
};

export type PropertyForPortfolio = { id: string; status: string };

function rentOf(l: LeaseForIncome): number {
  const n = Number(l.rent ?? 0);
  return Number.isFinite(n) && n > 0 ? n : 0;
}

/** Does the lease cover this day? An ended lease without an end date covers nothing (we can't tell when it ended). */
export function leaseCovers(l: LeaseForIncome, day: string): boolean {
  if (l.status === "ended" && !l.end_date) return false;
  if (l.start_date && l.start_date > day) return false;
  if (l.end_date && l.end_date < day) return false;
  return true;
}

/** Expected rent this month: the active leases that cover today. */
export function monthlyIncome(leases: LeaseForIncome[], today: string): number {
  return leases.filter((l) => l.status === "active" && leaseCovers(l, today)).reduce((s, l) => s + rentOf(l), 0);
}

export type MonthIncome = { month: string; total: number; current: boolean };

/** Expected rent per month for the last `count` months, oldest first, ending with this month. A lease counts in a month when it covers the 15th. */
export function incomeByMonth(leases: LeaseForIncome[], today: string, count = 12): MonthIncome[] {
  const y = Number(today.slice(0, 4));
  const m = Number(today.slice(5, 7)) - 1;
  const out: MonthIncome[] = [];
  for (let i = count - 1; i >= 0; i--) {
    const d = new Date(Date.UTC(y, m - i, 15));
    const day = d.toISOString().slice(0, 10);
    const total = leases.filter((l) => leaseCovers(l, day)).reduce((s, l) => s + rentOf(l), 0);
    out.push({ month: day.slice(0, 7), total, current: i === 0 });
  }
  return out;
}

export type Portfolio = {
  total: number;
  occupied: number;
  vacant: number;
  /** Occupied apartments whose active lease ends within END_REMINDER_DAYS. */
  ending: number;
  /** Apartments with at least one open fault. */
  withOpenFault: number;
};

export function portfolio(
  properties: PropertyForPortfolio[],
  leases: LeaseForIncome[],
  openFaultPropertyIds: string[],
  today: string,
): Portfolio {
  const ids = new Set(properties.map((p) => p.id));
  const horizon = addDays(today, END_REMINDER_DAYS);
  const ending = new Set(
    leases
      .filter((l) => l.status === "active" && l.end_date && l.end_date >= today && l.end_date <= horizon)
      .map((l) => l.property_id)
      .filter((id) => ids.has(id)),
  );
  return {
    total: properties.length,
    occupied: properties.filter((p) => p.status === "occupied").length,
    vacant: properties.filter((p) => p.status === "vacant").length,
    ending: ending.size,
    withOpenFault: new Set(openFaultPropertyIds.filter((id) => ids.has(id))).size,
  };
}

/** "2026-12" → "דצמ׳" style short Hebrew month name. */
export function shortMonth(month: string): string {
  const d = new Date(`${month}-15T12:00:00Z`);
  return new Intl.DateTimeFormat("he-IL", { month: "short", timeZone: "UTC" }).format(d);
}
