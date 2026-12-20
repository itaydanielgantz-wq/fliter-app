// Display helpers for faults, shared by server pages and client components.

export const PAYER_LABELS = { owner: "בעל הדירה", tenant: "דייר", fliter: "פליטר" } as const;
export type Payer = keyof typeof PAYER_LABELS;

export const OPENED_BY_LABELS = { tenant: "דייר", staff: "צוות" } as const;

/** 1200 → "1,200 ₪". */
export function formatShekels(n: number): string {
  return `${n.toLocaleString("he-IL", { maximumFractionDigits: 2 })} ₪`;
}

/** A Postgres numeric (string or number) → number, or null. */
export function toMoney(v: number | string | null | undefined): number | null {
  if (v === null || v === undefined || v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}
