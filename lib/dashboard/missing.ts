// "מה חסר": what still has to be typed in for the dashboard's numbers to be whole. Each line goes away once it is filled in.
// The apartments screen uses the same rules for its list, so the count and the list always agree. Pure, so it is unit-tested.
import { feeMissing } from "@/lib/properties/fee";
import { phoneKey } from "@/lib/tenant/phone";
import { toWaNumber } from "@/lib/whatsapp/link";
import { monthlyRent } from "./tiles";

export type GapApartment = {
  id: string;
  status: string;
  management_fee: number | string | null;
  management_percent: number | string | null;
  asking_price: number | string | null;
  vacant_since: string | null;
  bedek_end: string | null;
  owner: { phone: string | null } | null;
  /** The tenants of the active lease. */
  tenants: { phone: string | null }[];
};

const APARTMENT_GAPS = ["prices", "dates", "fees", "tenant_phones", "owner_phones"] as const;
export type ApartmentGap = (typeof APARTMENT_GAPS)[number];
export type MissingKey = ApartmentGap | "vendors" | "target" | "bedek";

export const MISSING_LABELS: Record<MissingKey, string> = {
  prices: "שכר דירה מבוקש",
  dates: "תאריך פינוי",
  fees: "דמי ניהול",
  tenant_phones: "טלפון של דייר",
  owner_phones: "טלפון של בעל הדירה",
  vendors: "ספקים",
  target: "יעד חודשי",
  bedek: "תקופת בדק",
};

export function isApartmentGap(key: unknown): key is ApartmentGap {
  return (APARTMENT_GAPS as readonly unknown[]).includes(key);
}

/** Which apartments a gap can be about. */
function concerns(key: ApartmentGap, p: GapApartment): boolean {
  if (key === "prices" || key === "dates") return p.status === "vacant";
  return key === "owner_phones" || p.status === "occupied";
}

export function lacks(key: ApartmentGap, p: GapApartment): boolean {
  if (!concerns(key, p)) return false;
  switch (key) {
    case "prices":
      return monthlyRent(p.asking_price) === null;
    case "dates":
      return p.vacant_since === null;
    case "fees":
      return feeMissing(p);
    case "tenant_phones":
      return p.tenants.length > 0 && !p.tenants.some((t) => phoneKey(t.phone));
    case "owner_phones":
      return !toWaNumber(p.owner?.phone ?? "");
  }
}

/** Where the missing thing is typed in. */
export function fixHref(key: ApartmentGap, p: GapApartment): string {
  if (key === "tenant_phones") return `/properties/${p.id}#tenants`;
  if (key === "owner_phones" && p.owner) return `/properties/${p.id}#owner`;
  return `/properties/${p.id}/edit`;
}

export type MissingItem = { key: MissingKey; label: string; detail: string; href: string };

function apartments(key: ApartmentGap, count: number): string {
  const kind = key === "prices" || key === "dates" ? ["פנויה", "פנויות"] : key === "owner_phones" ? null : ["מושכרת", "מושכרות"];
  if (count === 1) return kind ? `דירה ${kind[0]} אחת` : "דירה אחת";
  return kind ? `${count} דירות ${kind[1]}` : `${count} דירות`;
}

export function missingItems({ apartments: all, vendors, hasTarget }: { apartments: GapApartment[]; vendors: number; hasTarget: boolean }): MissingItem[] {
  const items: MissingItem[] = [];
  const add = (key: MissingKey, detail: string, href: string) => items.push({ key, label: MISSING_LABELS[key], detail, href });
  for (const key of APARTMENT_GAPS) {
    const count = all.filter((p) => lacks(key, p)).length;
    if (count > 0) add(key, `${apartments(key, count)} מתוך ${all.filter((p) => concerns(key, p)).length}`, `/properties?missing=${key}`);
  }
  if (vendors === 0) add("vendors", "עוד לא הוזן אף ספק", "/vendors");
  if (!hasTarget) add("target", "עוד לא נקבע יעד", "/target");
  if (all.length > 0 && all.every((p) => p.bedek_end === null)) add("bedek", "עוד לא סומנה דירה בתקופת בדק", "/properties");
  return items;
}
