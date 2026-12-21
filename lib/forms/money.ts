const MAX_MONEY = 10_000_000;

/** A typed amount: "5,500 ₪" → 5500. Empty → null. Not an amount → undefined. */
export function readMoney(text: string): number | null | undefined {
  const clean = text.replace(/[,\s₪]/g, "");
  if (clean === "") return null;
  if (!/^\d+(\.\d{1,2})?$/.test(clean)) return undefined;
  const n = Number(clean);
  return n <= MAX_MONEY ? n : undefined;
}
