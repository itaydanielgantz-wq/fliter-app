// The data export: every table as a CSV with Hebrew column headers (Excel-friendly: UTF-8 with BOM, CRLF).
// Keep in step with supabase/migrations: a new table or column goes here too.

export type ExportTable = { name: string; columns: [column: string, header: string][] };

const ID: [string, string] = ["id", "מזהה"];
const CREATED: [string, string] = ["created_at", "נוצר"];

export const EXPORT_TABLES: ExportTable[] = [
  { name: "app_users", columns: [["user_id", "מזהה משתמש"], ["name", "שם"], ["role", "תפקיד"]] },
  {
    name: "owners",
    columns: [ID, ["name", "שם"], ["phone", "טלפון"], ["notes", "הערות"], CREATED],
  },
  {
    name: "properties",
    columns: [
      ID,
      ["address", "כתובת"],
      ["city", "עיר"],
      ["unit", "דירה"],
      ["owner_id", "מזהה בעל הדירה"],
      ["status", "סטטוס"],
      ["approval_limit", "סף אישור"],
      ["management_fee", "דמי ניהול לחודש"],
      ["management_percent", "דמי ניהול (% משכר הדירה)"],
      ["bedek_start", "תחילת בדק"],
      ["bedek_end", "סוף בדק"],
      ["bedek_contractor_name", "קבלן בדק"],
      ["bedek_contractor_phone", "טלפון קבלן בדק"],
      ["floor", "קומה"],
      ["size_sqm", "שטח (מ״ר)"],
      ["rooms", "חדרים"],
      ["has_elevator", "מעלית"],
      ["balcony", "מרפסת"],
      ["parking", "חניה"],
      ["has_safe_room", "ממ״ד"],
      ["listing_type", "סוג"],
      ["asking_price", "מחיר מבוקש"],
      ["vacant_since", "פנויה מאז"],
      ["notes", "הערות"],
      ["contract_note", "הערת חוזה"],
      ["parking_rental", "השכרת חניה"],
      ["has_photos", "יש תמונות"],
      ["archived_at", "הועברה לארכיון"],
      CREATED,
    ],
  },
  {
    name: "leases",
    columns: [
      ID,
      ["property_id", "מזהה דירה"],
      ["start_date", "תחילת החוזה"],
      ["end_date", "סיום החוזה"],
      ["rent", "שכר דירה"],
      ["option_months", "אופציה (חודשים)"],
      ["option_notice_date", "מועד הודעה על אופציה"],
      ["option_terms", "תנאי האופציה"],
      ["renewal_status", "מצב חידוש"],
      ["renewal_status_at", "מצב החידוש עודכן"],
      ["status", "סטטוס"],
      ["token", "קוד קישור לדייר"],
      ["token_created_at", "הקישור נוצר"],
      CREATED,
    ],
  },
  {
    name: "lease_tenants",
    columns: [ID, ["lease_id", "מזהה חוזה"], ["name", "שם"], ["phone", "טלפון"], ["id_number", "ת.ז."]],
  },
  {
    name: "guarantees",
    columns: [ID, ["lease_id", "מזהה חוזה"], ["kind", "סוג"], ["amount", "סכום"], ["notes", "הערות"], ["returned", "הוחזרה"]],
  },
  {
    name: "lease_documents",
    columns: [ID, ["lease_id", "מזהה חוזה"], ["path", "קובץ"], ["kind", "סוג"], ["uploaded_at", "הועלה"]],
  },
  {
    name: "property_photos",
    columns: [ID, ["property_id", "מזהה דירה"], ["path", "קובץ"], ["kind", "סוג"], ["taken_at", "צולמה"], ["is_cover", "תמונה ראשית"]],
  },
  { name: "vendors", columns: [ID, ["name", "שם"], ["phone", "טלפון"], ["trades", "תחומים"], ["commission_percent", "עמלה (%)"], CREATED] },
  {
    name: "tickets",
    columns: [
      ID,
      ["property_id", "מזהה דירה"],
      ["lease_id", "מזהה חוזה"],
      ["category", "תחום"],
      ["description", "תיאור"],
      ["status", "סטטוס"],
      ["vendor_id", "מזהה ספק"],
      ["estimated_cost", "הערכת עלות"],
      ["owner_approved_at", "אישור בעל הדירה"],
      ["owner_approval_note", "הערת אישור"],
      ["scheduled_at", "מועד הגעה"],
      ["vendor_cost", "עלות ספק"],
      ["payer", "משלם"],
      ["owner_charge", "חיוב בעל הדירה"],
      ["commission", "עמלה מהספק"],
      ["urgency", "דחיפות"],
      ["triage", "הצעת מיון"],
      ["triage_confirmed_at", "המיון אושר"],
      ["opened_by", "נפתחה על ידי"],
      ["created_at", "נפתחה"],
      ["closed_at", "נסגרה"],
    ],
  },
  { name: "ticket_photos", columns: [ID, ["ticket_id", "מזהה תקלה"], ["path", "קובץ"]] },
  {
    name: "ticket_events",
    columns: [ID, ["ticket_id", "מזהה תקלה"], ["kind", "סוג"], ["text", "טקסט"], ["at", "זמן"], ["by_user", "מזהה משתמש"]],
  },
  { name: "month_rents", columns: [["month", "חודש"], ["property_id", "מזהה דירה"], ["rent", "שכר דירה צפוי"]] },
  { name: "month_rents_removed", columns: [["month", "חודש"], ["rent", "שכר דירה של דירות שנמחקו"]] },
  {
    name: "monthly_targets",
    columns: [
      ["month", "חודש"],
      ["rent", "יעד שכר דירה"],
      ["management", "יעד דמי ניהול"],
      ["commission", "יעד עמלות"],
      ["updated_at", "עודכן"],
      ["updated_by", "עודכן על ידי"],
    ],
  },
  {
    name: "yearly_targets",
    columns: [["year", "שנה"], ["rent", "יעד הכנסה שנתי"], ["updated_at", "עודכן"], ["updated_by", "עודכן על ידי"]],
  },
  {
    name: "reminders",
    columns: [
      ID,
      ["text", "תזכורת"],
      ["due_date", "לתאריך"],
      ["kind", "סוג"],
      ["due_time", "שעה"],
      ["assignee", "למי"],
      ["property_id", "מזהה דירה"],
      ["created_by", "נוצר על ידי"],
      CREATED,
      ["done_at", "בוצע"],
      ["listing_photos", "משימת צילום"],
    ],
  },
  {
    name: "listings",
    columns: [
      ["property_id", "מזהה דירה"],
      ["body", "נוסח הפוסט"],
      ["publish_on", "תאריך פרסום"],
      ["publish_at", "שעת פרסום"],
      ["posted_at", "פורסם"],
      CREATED,
    ],
  },
  {
    name: "promotion_approvals",
    columns: [["post_key", "פוסט"], ["publish_on", "תאריך פרסום"], ["approved_at", "אושר"], ["posted_at", "פורסם"]],
  },
  {
    name: "reels",
    columns: [["property_id", "מזהה דירה"], ["path", "קובץ סרטון"], ["cover_path", "תמונת שער"], ["made_from", "טביעת תוכן"], CREATED],
  },
  { name: "tenant_submissions", columns: [ID, ["token", "קוד קישור לדייר"], ["at", "זמן"]] },
  {
    name: "contract_drafts",
    columns: [
      ID,
      ["path", "קובץ"],
      ["original_name", "שם הקובץ"],
      ["status", "סטטוס"],
      ["property_id", "מזהה דירה"],
      ["new_property", "דירה חדשה"],
      ["extracted", "נתונים שחולצו"],
      ["error", "שגיאה"],
      ["read_started_at", "תחילת קריאה"],
      CREATED,
      ["created_by", "נוצר על ידי"],
    ],
  },
];

// A cell that starts with one of these can run as a formula in Excel (CSV injection). Tenants type fault
// descriptions, so text cells that start like that get a leading apostrophe. Plain numbers and phone
// numbers ("+972 50…", "-5") are left alone: they hold only digits, spaces and + - ( ) .
const FORMULA_START = /^[=+\-@\t\r]/;
const PLAIN_NUMBER = /^[+-]?[\d\s().-]*$/;

function cell(value: unknown): string {
  if (value === null || value === undefined) return "";
  let s: string;
  if (Array.isArray(value)) s = value.join("; ");
  else if (typeof value === "object") s = JSON.stringify(value);
  else if (typeof value === "boolean") s = value ? "כן" : "לא";
  else s = String(value);
  if (typeof value === "string" && FORMULA_START.test(s) && !PLAIN_NUMBER.test(s)) s = `'${s}`;
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

/** Rows → CSV text: BOM, a Hebrew header row, then one line per row (CRLF). */
export function toCsv(table: ExportTable, rows: Record<string, unknown>[]): string {
  const lines = [table.columns.map(([, header]) => cell(header)).join(",")];
  for (const row of rows) lines.push(table.columns.map(([column]) => cell(row[column])).join(","));
  return `\uFEFF${lines.join("\r\n")}\r\n`;
}
