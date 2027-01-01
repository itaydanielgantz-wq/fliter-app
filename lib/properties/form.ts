// The apartment form ("עריכת דירה" / "דירה חדשה"): what was typed → the fields save_apartment takes, or what is wrong.
import { z } from "zod";
import { GUARANTEE_KINDS, type GuaranteeKind } from "@/lib/ai/schemas";
import { isDate } from "@/lib/dates";
import { readMoney } from "@/lib/forms/money";
import { todayInIsrael } from "@/lib/leases/reminders";
import { readPercent } from "@/lib/vendors/parse";
import { toWaNumber } from "@/lib/whatsapp/link";

export const DEFAULT_APPROVAL_LIMIT = 500;
/** The owner picker's "בעל דירה חדש". */
export const NEW_OWNER = "new";

const MAX_TEXT = 120;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const APARTMENT_FORM_FIELDS = [
  "address", "city", "unit", "ownerId", "ownerName", "ownerPhone", "approvalLimit", "managementFee", "managementPercent", "rent",
  "bedekStart", "bedekEnd", "bedekContractorName", "bedekContractorPhone", "vacantSince", "guarantees",
] as const;
export type ApartmentFormValues = Record<(typeof APARTMENT_FORM_FIELDS)[number], string>;

/** One guarantee as the form holds it; the whole list travels in the `guarantees` field as JSON. No id = a new one. */
export type GuaranteeRow = { id: string | null; kind: string; amount: string; notes: string };
const GuaranteeRows = z
  .array(z.object({ id: z.uuid().nullable(), kind: z.string(), amount: z.string().max(20), notes: z.string().max(300) }))
  .max(30);

export type ApartmentFields = {
  address: string;
  city: string;
  unit: string | null;
  ownerId: string | null;
  ownerName: string | null;
  ownerPhone: string | null;
  approvalLimit: number;
  /** ₪ per month, or a percent of the rent: one of the two, or none when not known. */
  managementFee: number | null;
  managementPercent: number | null;
  rent: number | null;
  bedekStart: string | null;
  bedekEnd: string | null;
  bedekContractorName: string | null;
  bedekContractorPhone: string | null;
  /** The day a vacant apartment became empty. Null when nobody said, and for a rented one. */
  vacantSince: string | null;
  /** The active lease's full list. Null when the form had none to show (a vacant apartment): nothing changes. */
  guarantees: { id: string | null; kind: GuaranteeKind; amount: number | null; notes: string | null }[] | null;
};

export type ApartmentFormResult = { ok: true; fields: ApartmentFields } | { ok: false; message: string };

/** The typed list → the rows to save, null for no list, or a Hebrew message. */
function readGuarantees(json: string): ApartmentFields["guarantees"] | string {
  if (json === "") return null;
  let rows: GuaranteeRow[];
  try {
    rows = GuaranteeRows.parse(JSON.parse(json));
  } catch {
    return "לא הצלחנו לקרוא את הבטוחות. רעננו את הדף ונסו שוב.";
  }
  const out: NonNullable<ApartmentFields["guarantees"]> = [];
  for (const row of rows) {
    const kind = GUARANTEE_KINDS.find((k) => k === row.kind);
    if (!kind) return "בחרו סוג לכל בטוחה.";
    const amount = readMoney(row.amount);
    if (amount === undefined) return "כתבו את סכום הבטוחה במספרים, למשל 10,000.";
    out.push({ id: row.id, kind, amount, notes: row.notes.trim() || null });
  }
  return out;
}

export function readApartmentForm(values: ApartmentFormValues): ApartmentFormResult {
  const v = Object.fromEntries(APARTMENT_FORM_FIELDS.map((k) => [k, (values[k] ?? "").trim()])) as ApartmentFormValues;
  const no = (message: string): ApartmentFormResult => ({ ok: false, message });

  if (!v.address) return no("כתבו את הכתובת.");
  if (!v.city) return no("כתבו את העיר.");
  if ([v.address, v.city, v.unit, v.ownerName, v.bedekContractorName].some((t) => t.length > MAX_TEXT)) {
    return no("אחד השדות ארוך מדי.");
  }

  const newOwner = v.ownerId === NEW_OWNER;
  if (newOwner && !v.ownerName) return no("כתבו את שם בעל הדירה.");
  if (newOwner && v.ownerPhone && !toWaNumber(v.ownerPhone)) {
    return no("מספר הטלפון של בעל הדירה לא נראה תקין. בדקו אותו ונסו שוב.");
  }
  if (!newOwner && v.ownerId && !UUID_RE.test(v.ownerId)) return no("בחרו בעל דירה מהרשימה.");

  const approvalLimit = readMoney(v.approvalLimit);
  if (approvalLimit === undefined) return no("כתבו את סף האישור במספרים, למשל 500.");
  const managementFee = readMoney(v.managementFee);
  if (managementFee === undefined) return no("כתבו את דמי הניהול במספרים, למשל 350.");
  const managementPercent = readPercent(v.managementPercent);
  if (managementPercent === undefined) return no("כתבו את העמלה באחוזים, מספר בין 0 ל-100.");
  if (managementFee !== null && managementPercent !== null) return no("מלאו רק אחד מהשניים: עמלה באחוזים או מחיר קבוע.");
  const rent = readMoney(v.rent);
  if (rent === undefined) return no("כתבו את שכר הדירה במספרים, למשל 5500.");

  if ([v.bedekStart, v.bedekEnd].some((d) => d && !isDate(d))) return no("התאריך של תקופת הבדק לא תקין.");
  if (v.bedekStart && v.bedekEnd && v.bedekStart > v.bedekEnd) return no("סוף תקופת הבדק צריך להיות אחרי ההתחלה.");
  if (!v.bedekEnd && (v.bedekStart || v.bedekContractorName || v.bedekContractorPhone)) return no("כתבו עד מתי תקופת הבדק.");
  if (v.bedekContractorPhone && !toWaNumber(v.bedekContractorPhone)) {
    return no("מספר הטלפון של הקבלן לא נראה תקין. בדקו אותו ונסו שוב.");
  }
  if (v.vacantSince && !isDate(v.vacantSince)) return no('התאריך של "פנויה מאז" לא תקין.');
  if (v.vacantSince && v.vacantSince > todayInIsrael()) return no('התאריך של "פנויה מאז" עוד לא הגיע.');

  const guarantees = readGuarantees(v.guarantees);
  if (typeof guarantees === "string") return no(guarantees);

  return {
    ok: true,
    fields: {
      address: v.address,
      city: v.city,
      unit: v.unit || null,
      ownerId: newOwner ? null : v.ownerId || null,
      ownerName: newOwner ? v.ownerName : null,
      ownerPhone: newOwner ? v.ownerPhone || null : null,
      approvalLimit: approvalLimit ?? DEFAULT_APPROVAL_LIMIT,
      managementFee,
      managementPercent,
      rent,
      bedekStart: v.bedekStart || null,
      bedekEnd: v.bedekEnd || null,
      bedekContractorName: v.bedekContractorName || null,
      bedekContractorPhone: v.bedekContractorPhone || null,
      vacantSince: v.vacantSince || null,
      guarantees,
    },
  };
}
