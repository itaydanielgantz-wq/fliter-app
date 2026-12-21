// Turns the client's apartments sheet ("דירות פליטר", Google Sheets values) into rows for the existing schema:
// owners, properties, leases and lease_tenants. Pure: no I/O, so it is unit-tested with synthetic rows and the
// real sheet never has to enter the repo.
//
// Rules that protect personal data:
// - Only the columns named in COLUMNS are read. Any other column (an ID column, for one) is never touched.
// - lease_tenants.id_number is never filled.
// - A bare 9-digit number is never taken as a phone, and bare 8-9 digit numbers are removed from every cell read,
//   since they may be ID numbers.
import { toWaNumber } from "@/lib/whatsapp/link";

export type PlanOwner = { key: string; name: string; phone: string | null; notes: string | null };
export type PlanTenant = { name: string; phone: string | null };
export type PlanLease = {
  start_date: string | null;
  end_date: string | null;
  rent: number | null;
  option_months: number | null;
  option_terms: string | null;
  tenants: PlanTenant[];
};
/** Columns added by migration 0006. */
export type PlanDetails = {
  floor: string | null;
  size_sqm: number | null;
  rooms: number | null;
  has_elevator: boolean | null;
  balcony: string | null;
  parking: string | null;
  has_safe_room: boolean | null;
  listing_type: string | null;
  asking_price: number | null;
  notes: string | null;
  contract_note: string | null;
  parking_rental: string | null;
  has_photos: boolean | null;
};
export type PlanProperty = {
  sheetRow: string;
  address: string;
  city: string;
  unit: string | null;
  ownerKey: string | null;
  status: "occupied" | "vacant";
  details: PlanDetails;
  lease: PlanLease | null;
};
export type PlanWarning = { sheetRow: string; message: string };
export type ImportPlan = {
  owners: PlanOwner[];
  properties: PlanProperty[];
  skipped: { sheetRow: string; reason: string }[];
  warnings: PlanWarning[];
};

/** The sheet's column headers this import reads. Nothing else is read. */
const COLUMNS = {
  number: "מספר",
  owner: "בעל דירה",
  address: "רחוב ומס'",
  city: "עיר",
  tenant: "שוכר",
  start: "תאריך כניסה",
  end: "תאריך יציאה",
  price: "מחיר",
  notes: "הערות",
  contract: "חוזה",
  kind: "סוג",
  floor: "קומה",
  sqm: "מר",
  elevator: "מעלית",
  balcony: "מרפסת",
  rooms: "חדרים",
  parking: "חניה",
  safeRoom: "ממ״ד",
  parkingRental: "חנייה להשכרה",
  photos: "תמונות",
  tenantPhone: "טלפון דייר",
  ownerPhone: "טלפון בעל דירה",
  option: "אופציה",
} as const;
type Column = keyof typeof COLUMNS;

/** A monthly rent above this is a sale price. */
const MAX_RENT = 100_000;

const normHeader = (s: string) => s.trim().replace(/[׳’`]/g, "'").replace(/\s+/g, " ");
const clean = (s: string | undefined) => (s ?? "").replace(/\s+/g, " ").trim();
const isNone = (s: string) => s === "" || s === "אין";

/** Removes bare 8-9 digit numbers (possible ID numbers) from free text. Phones with dashes, prices with commas and
 * dates are left alone. */
export function scrubIdNumbers(value: string): string {
  return value.replace(/(?<![\d,.\-/])\d{8,9}(?![\d,.\-/])/g, "[הוסר]");
}

/** "כן" → true, "לא" → false, else null. */
export function parseYesNo(value: string): boolean | null {
  const v = clean(value);
  return v === "כן" ? true : v === "לא" ? false : null;
}

/** "70.12" → 70.12. Null for empty or text. */
export function parseNumber(value: string): number | null {
  const v = clean(value);
  return /^\d+(\.\d+)?$/.test(v) ? Number(v) : null;
}

/** "01.09.2026" / "1.2.2027" → "2026-09-01", or null. */
export function parseDate(value: string): string | null {
  const m = clean(value).match(/^(\d{1,2})\.(\d{1,2})\.(\d{4})$/);
  if (!m) return null;
  const [d, mo, y] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const date = new Date(Date.UTC(y, mo - 1, d));
  if (date.getUTCFullYear() !== y || date.getUTCMonth() !== mo - 1 || date.getUTCDate() !== d) return null;
  return date.toISOString().slice(0, 10);
}

/** The digits of a monthly rent ("4,900 ש"ח" → 4900). Null when empty or when it is a sale price. */
export function parseRent(value: string): number | null {
  const digits = clean(value).replace(/[^\d]/g, "");
  if (!digits) return null;
  const n = Number(digits);
  return n > MAX_RENT ? null : n;
}

/**
 * The phone numbers in a cell, in order, without the text around them.
 * A token is kept when it starts with "+", has dashes, or is a 10-digit number: a bare 9-digit number may be an
 * ID number and is dropped.
 */
export function extractPhones(value: string): string[] {
  const out: string[] = [];
  for (const token of clean(value).match(/\+?\d[\d-]*\d/g) ?? []) {
    const digits = token.replace(/\D/g, "");
    if (digits.length < 9) continue;
    const formatted = token.startsWith("+") || token.includes("-");
    if (!formatted && digits.length !== 10) continue;
    out.push(token);
  }
  return out;
}

/** "A ו-B" with a phone for each → two tenants. Otherwise one tenant with the first phone. */
export function splitTenants(nameCell: string, phones: string[]): PlanTenant[] {
  const name = clean(nameCell);
  if (isNone(name)) return [];
  if (phones.length >= 2) {
    const parts = name.split(/\s+ו(?=\S)/).map((p) => p.trim()).filter(Boolean);
    if (parts.length === phones.length) return parts.map((p, i) => ({ name: p, phone: phones[i] }));
  }
  return [{ name, phone: phones[0] ?? null }];
}

const UNIT_PART = /^(?:דירה|יחידה|יחידת)\s+(.+)$/;

/** Street address and unit from the address cell, or the unit from the notes ("דירה 4"). */
export function parseAddress(addressCell: string, notes: string): { address: string; unit: string | null } {
  const raw = clean(addressCell);
  const bracket = raw.match(/^(.*)\(([^)]*\d[^)]*)\)$/);
  if (bracket) {
    const before = bracket[1].trim().replace(/,$/, "");
    const unitPart = before.includes(",") ? before.slice(before.lastIndexOf(",") + 1).trim() : "";
    const unit = unitPart.match(UNIT_PART)?.[1] ?? null;
    return { address: bracket[2].trim(), unit };
  }
  const comma = raw.lastIndexOf(",");
  if (comma > 0) {
    const unit = raw.slice(comma + 1).trim().match(UNIT_PART)?.[1];
    if (unit) return { address: raw.slice(0, comma).trim(), unit };
  }
  const fromNotes = clean(notes).match(/(?:^|[\s,;])דירה\s+(\d+)/);
  return { address: raw, unit: fromNotes ? fromNotes[1] : null };
}

/** "שנה נוספת…" → 12. Null when it can't tell. */
export function parseOptionMonths(value: string): number | null {
  return /שנה נוספת/.test(clean(value)) ? 12 : null;
}

function findHeader(rows: string[][]): { index: number; col: Record<Column, number> } {
  const target = normHeader(COLUMNS.address);
  const index = rows.findIndex((r) => r.some((c) => normHeader(c ?? "") === target));
  if (index < 0) throw new Error(`header row not found (no "${COLUMNS.address}" column)`);
  const header = rows[index].map((c) => normHeader(c ?? ""));
  const col = {} as Record<Column, number>;
  for (const [key, name] of Object.entries(COLUMNS) as [Column, string][]) col[key] = header.indexOf(normHeader(name));
  return { index, col };
}

/** Builds what to insert, what to skip and what to tell Li. `today` is "YYYY-MM-DD". */
export function buildImportPlan(rows: string[][], today: string): ImportPlan {
  const { index, col } = findHeader(rows);
  const plan: ImportPlan = { owners: [], properties: [], skipped: [], warnings: [] };
  const ownerPhones = new Map<string, { name: string; phones: { phone: string; sheetRow: string }[]; notes: string[] }>();

  rows.slice(index + 1).forEach((r, i) => {
    const get = (c: Column) => (col[c] >= 0 ? scrubIdNumbers(clean(r[col[c]])) : "");
    const text = (c: Column) => get(c) || null;
    if (r.every((c) => clean(c) === "")) return;
    const sheetRow = get("number") || `שורה ${index + i + 2}`;
    const warn = (message: string) => plan.warnings.push({ sheetRow, message });

    if (!get("address")) {
      plan.skipped.push({ sheetRow, reason: "אין כתובת" });
      return;
    }
    const kind = get("kind");
    if (kind.includes("מכירה") && !kind.includes("השכרה")) {
      plan.skipped.push({ sheetRow, reason: "מכירה בלבד" });
      return;
    }

    // Owner
    const ownerName = get("owner");
    let ownerKey: string | null = null;
    if (ownerName) {
      ownerKey = ownerName;
      const entry = ownerPhones.get(ownerKey) ?? { name: ownerName, phones: [], notes: [] };
      const cell = get("ownerPhone");
      const phones = extractPhones(cell);
      if (phones[0]) entry.phones.push({ phone: phones[0], sheetRow });
      // A second phone or a contact name beside the phone goes to the owner's notes, as written.
      if ((phones.length > 1 || /[א-ת]/.test(cell)) && !entry.notes.includes(cell)) entry.notes.push(cell);
      ownerPhones.set(ownerKey, entry);
    } else {
      warn("אין בעל דירה");
    }

    // Property
    const { address, unit } = parseAddress(get("address"), get("notes"));
    const rawPrice = get("price");
    const rent = parseRent(rawPrice);
    const priceDigits = rawPrice.replace(/[^\d]/g, "");
    const extraNotes: string[] = [];

    // Lease
    const tenantCell = get("tenant");
    const tenantPhones = extractPhones(get("tenantPhone"));
    const tenants = splitTenants(tenantCell, tenantPhones);
    const start = parseDate(get("start"));
    const end = parseDate(get("end"));
    let lease: PlanLease | null = null;
    if (tenants.length > 0 || start) {
      const optionText = get("option");
      const option_months = parseOptionMonths(optionText);
      if (optionText && option_months === null) warn(`משך האופציה לא זוהה (נשמר רק הנוסח): "${optionText}"`);
      lease = { start_date: start, end_date: end, rent, option_months, option_terms: optionText || null, tenants };
      if (tenants.length === 0) warn("חוזה בלי שם שוכר");
      if (end && end < today) warn(`החוזה הסתיים ב-${end}: לבדוק אם הוארך`);
      if (tenantPhones.length > tenants.length) warn("יש יותר טלפונים מדיירים: נשמר רק הראשון");
      for (const t of tenants) {
        if (/(^|\s)\S$/.test(t.name)) warn(`שם שוכר חלקי: "${t.name}"`);
        if (t.phone && !t.phone.startsWith("+") && !toWaNumber(t.phone)) warn(`טלפון שוכר לא תקין: ${t.phone}`);
        if (t.phone?.startsWith("+") && !t.phone.startsWith("+972")) warn("טלפון שוכר מחו״ל: אין קישור וואטסאפ");
      }
    } else if (end) {
      extraNotes.push(`תאריך יציאה בגיליון: ${end}`);
    }

    const details: PlanDetails = {
      floor: text("floor"),
      size_sqm: parseNumber(get("sqm")),
      rooms: parseNumber(get("rooms")),
      has_elevator: parseYesNo(get("elevator")),
      balcony: text("balcony"),
      parking: text("parking"),
      has_safe_room: parseYesNo(get("safeRoom")),
      listing_type: text("kind"),
      asking_price: !lease && priceDigits ? Number(priceDigits) : null,
      notes: [get("notes"), ...extraNotes].filter(Boolean).join("; ") || null,
      contract_note: text("contract"),
      parking_rental: text("parkingRental"),
      has_photos: get("photos") ? true : null,
    };
    if (get("sqm") && details.size_sqm === null) warn(`שטח לא מספרי, לא נשמר: "${get("sqm")}"`);

    plan.properties.push({
      sheetRow, address, city: get("city"), unit, ownerKey, status: lease ? "occupied" : "vacant", details, lease,
    });
  });

  // One owner per name. The phone that appears most wins; rows with another phone get a warning.
  for (const [key, { name, phones, notes }] of ownerPhones) {
    const counts = new Map<string, number>();
    for (const p of phones) counts.set(p.phone, (counts.get(p.phone) ?? 0) + 1);
    let phone: string | null = null;
    for (const [p, n] of counts) if (phone === null || n > (counts.get(phone) ?? 0)) phone = p;
    for (const p of phones) {
      if (p.phone !== phone) plan.warnings.push({ sheetRow: p.sheetRow, message: `טלפון בעל דירה שונה מהשאר (${name}): נשמר ${phone}` });
    }
    if (phone && !toWaNumber(phone)) plan.warnings.push({ sheetRow: phones[0].sheetRow, message: `טלפון בעל דירה לא תקין: ${phone}` });
    plan.owners.push({ key, name, phone, notes: notes.join("; ") || null });
  }

  // Same street address, no unit: the UI can't tell those apartments apart.
  const byAddress = new Map<string, PlanProperty[]>();
  for (const p of plan.properties) {
    if (p.unit) continue;
    const k = `${p.address}|${p.city}`;
    byAddress.set(k, [...(byAddress.get(k) ?? []), p]);
  }
  for (const group of byAddress.values()) {
    if (group.length < 2) continue;
    for (const p of group) plan.warnings.push({ sheetRow: p.sheetRow, message: `${group.length} דירות ב${p.address} בלי מספר דירה` });
  }

  return plan;
}
