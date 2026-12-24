// The apartments to pick from, on every screen that asks "which apartment?". Pure, unit-tested.
// Two apartments never get the same text: many share an address and have no flat number.
import { formatAddress } from "./address";

export type ApartmentRow = {
  id: string;
  address: string;
  city: string;
  unit: string | null;
  floor: string | null;
  rooms: number | string | null;
  sizeSqm: number | string | null;
  ownerName: string | null;
  /** Tenants of the active lease. */
  tenants: string[];
};

/** `label` = `place` · `about`, and is unique in the list. */
export type ApartmentOption = { id: string; label: string; place: string; about: string };

const SEPARATOR = " · ";

/** Shown only between apartments that would otherwise look the same, in this order, and only when it differs. */
const DETAILS: ((r: ApartmentRow) => string | null)[] = [
  (r) => (r.unit?.trim() && r.floor?.trim() ? formatAddress({ address: "", floor: r.floor }) : null),
  (r) => (r.rooms === null ? null : `${Number(r.rooms)} חדרים`),
  (r) => (r.sizeSqm === null ? null : `${Number(r.sizeSqm)} מ״ר`),
  (r) => (r.ownerName?.trim() ? `בעל הדירה: ${r.ownerName.trim()}` : null),
];

type Draft = { row: ApartmentRow; place: string; about: string[] };
const labelOf = (d: Draft) => [d.place, ...d.about].join(SEPARATOR);

/** The groups of apartments that still read the same. */
function lookalikes(drafts: Draft[]): Draft[][] {
  const groups = new Map<string, Draft[]>();
  for (const d of drafts) groups.set(labelOf(d), [...(groups.get(labelOf(d)) ?? []), d]);
  return [...groups.values()].filter((g) => g.length > 1);
}

/**
 * Give it every apartment and filter the result: the labels are then the same on every screen.
 * Sorted by label, house numbers as numbers.
 */
export function apartmentOptions(rows: ApartmentRow[]): ApartmentOption[] {
  const drafts: Draft[] = [...rows]
    .sort((a, b) => (a.id < b.id ? -1 : 1)) // the numbering below must not depend on the order of the rows
    .map((row) => {
      const tenants = row.tenants.map((t) => t.replace(/\s+/g, " ").trim()).filter(Boolean);
      return { row, place: formatAddress(row) || "בלי כתובת", about: tenants.length ? [tenants.join(", ")] : [] };
    });
  for (const detail of DETAILS) {
    for (const group of lookalikes(drafts)) {
      const values = group.map((d) => detail(d.row));
      if (new Set(values).size > 1) group.forEach((d, i) => values[i] && d.about.push(values[i]));
    }
  }
  for (let same = lookalikes(drafts); same.length; same = lookalikes(drafts)) {
    for (const group of same) group.forEach((d, i) => d.about.push(`רשומה ${i + 1} מתוך ${group.length}`));
  }
  return drafts
    .map((d) => ({ id: d.row.id, label: labelOf(d), place: d.place, about: d.about.join(SEPARATOR) }))
    .sort((a, b) => a.label.localeCompare(b.label, "he", { numeric: true }));
}

const plain = (text: string) =>
  text
    .toLocaleLowerCase("he")
    .replace(/["'׳״\u200e]/g, "")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();

/** Every typed word must appear, in any order. A number matches from its first digit: "48" is not in "148". */
export function searchApartments<O extends Pick<ApartmentOption, "label">>(options: O[], query: string): O[] {
  const tests = plain(query)
    .split(" ")
    .filter(Boolean)
    .map((w) => new RegExp(/^\d/.test(w) ? `(?<!\\d)${w}` : w, "u"));
  return options.filter((o) => tests.every((t) => t.test(plain(o.label))));
}
