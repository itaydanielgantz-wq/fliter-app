// The apartment's management fee: a percent of the rent, or a fixed amount per month. Pure, so it is unit-tested.
import { toMoney } from "@/lib/tickets/format";

type Amount = number | string | null;
export type Fee = { management_fee: Amount; management_percent: Amount };

/** ₪ per month. Null when no fee was typed in, or when it is a percent and the rent is not known. */
export function monthlyFee(fee: Fee, rent: Amount): number | null {
  const fixed = toMoney(fee.management_fee);
  if (fixed !== null) return fixed;
  const percent = toMoney(fee.management_percent);
  const base = toMoney(rent);
  return percent === null || base === null ? null : Math.round(base * percent) / 100;
}

export function feeMissing(fee: Fee): boolean {
  return toMoney(fee.management_fee) === null && toMoney(fee.management_percent) === null;
}
