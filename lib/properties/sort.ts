// The order of the apartment list: a press on a column title sorts by that column, a second press turns it around.

import type { Reminder } from "@/lib/leases/reminders";
import { formatAddress, type AddressParts } from "./address";

export const SORT_COLUMNS = [
  { key: "city", label: "עיר" },
  { key: "street", label: "רחוב" },
  { key: "owner", label: "בעל הדירה" },
  { key: "tenants", label: "דיירים" },
  { key: "status", label: "מצב" },
  { key: "reminders", label: "תזכורות" },
] as const;

export type SortKey = (typeof SORT_COLUMNS)[number]["key"];
export type Sort = { key: SortKey; dir: "asc" | "desc" };

export const DEFAULT_SORT: Sort = { key: "city", dir: "asc" };

export type SortableApartment = AddressParts & {
  status: "occupied" | "vacant";
  ownerName: string | null;
  tenants: string[];
  reminders: Reminder[];
};

type Param = string | string[] | undefined;

export function parseSort({ sort, dir }: { sort?: Param; dir?: Param }): Sort {
  const column = SORT_COLUMNS.find((c) => c.key === sort);
  return column ? { key: column.key, dir: dir === "desc" ? "desc" : "asc" } : DEFAULT_SORT;
}

export function nextSort(current: Sort, key: SortKey): Sort {
  return { key, dir: current.key === key && current.dir === "asc" ? "desc" : "asc" };
}

/** The street column: street, number and flat. The city has a column of its own. */
export const streetText = (a: AddressParts) => formatAddress({ ...a, city: null });

// null = nothing to sort by: such apartments stay last in both directions.
const VALUES: Record<SortKey, (a: SortableApartment) => string | number | null> = {
  city: (a) => a.city?.trim() || null,
  street: (a) => streetText(a) || null,
  owner: (a) => a.ownerName?.trim() || null,
  tenants: (a) => a.tenants.join(", ") || null,
  status: (a) => (a.status === "vacant" ? 0 : 1),
  reminders: (a) => (a.reminders.length ? Math.min(...a.reminders.map((r) => r.daysLeft)) : null),
};

// Numbers inside the text count as numbers: "הרצל 9" comes before "הרצל 10".
const collator = new Intl.Collator("he", { numeric: true });

function compare(a: SortableApartment, b: SortableApartment, { key, dir }: Sort): number {
  const x = VALUES[key](a);
  const y = VALUES[key](b);
  if (x === null || y === null) return Number(x === null) - Number(y === null);
  const order = typeof x === "number" && typeof y === "number" ? x - y : collator.compare(String(x), String(y));
  return dir === "desc" ? -order : order;
}

/** A sorted copy. Apartments that are equal in the chosen column go by city and then by street. */
export function sortApartments<T extends SortableApartment>(rows: T[], sort: Sort): T[] {
  return [...rows].sort(
    (a, b) => compare(a, b, sort) || compare(a, b, DEFAULT_SORT) || compare(a, b, { key: "street", dir: "asc" }),
  );
}
