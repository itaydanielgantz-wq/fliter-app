import { z } from "zod";
import { TENANT_CATEGORIES } from "@/lib/tenant/categories";

// What Claude extracts from a lease. Structured outputs need every property listed as required,
// so a field that is not written in the contract is `null` (never left out, never guessed).
// Keep to JSON-schema features structured outputs support: objects, arrays, strings, numbers,
// booleans, enums and nullable (anyOf with null). No min/max or string formats.

export const GUARANTEE_KINDS = ["cheque", "bank", "promissory", "deposit", "other"] as const;

const text = (description: string) => z.string().nullable().describe(description);
const isoDate = (description: string) => z.string().nullable().describe(`${description}. YYYY-MM-DD, or null`);

const NoticePeriodSchema = z.object({
  amount: z.number().describe("The number, as written"),
  unit: z.enum(["days", "weeks", "months"]),
});

export const ContractFieldsSchema = z.object({
  isLease: z.boolean().describe("true only if the document is a residential lease (חוזה שכירות), or an addendum or extension of one (נספח, הארכה)"),
  address: text("Street and house number of the rented apartment, without the city"),
  city: text("City of the rented apartment"),
  unit: text("Apartment number / floor designation, as written"),
  ownerName: text("Full name of the landlord (המשכיר)"),
  ownerPhone: text("Landlord phone, as written"),
  tenants: z
    .array(
      z.object({
        name: z.string().describe("Tenant full name"),
        phone: text("Tenant phone, as written"),
      }),
    )
    .describe("Every tenant (השוכר / השוכרים) named in the contract; empty if none"),
  startDate: isoDate("Lease start date"),
  endDate: isoDate("Lease end date"),
  rent: z.number().nullable().describe("Monthly rent in shekels, a number only"),
  optionMonths: z.number().nullable().describe("Length of the extension option in months, if there is an option clause"),
  optionNoticeDate: isoDate("Last date to give notice of using the option, only if the contract writes a date"),
  /** Set only when optionNoticeDate was worked out from it (lib/leases/option-notice.ts); older drafts don't have it. */
  optionNoticeBefore: NoticePeriodSchema.nullable().optional(),
  guarantees: z
    .array(
      z.object({
        kind: z
          .enum(GUARANTEE_KINDS)
          .describe("cheque = שיק ביטחון, bank = ערבות בנקאית, promissory = שטר חוב, deposit = פיקדון, other"),
        amount: z.number().nullable().describe("Amount in shekels"),
        notes: text("Short note, e.g. the guarantor's name"),
      }),
    )
    .describe("Every security / guarantee in the contract; empty if none"),
  // The builder's warranty (lib/ai/contract-extract.ts fills these from `bedek` below). Drafts read before 1.2027 don't have them.
  bedekStart: z.string().nullable().optional(),
  bedekEnd: z.string().nullable().optional(),
  /** Set only when bedekEnd was worked out from it. */
  bedekMonths: z.number().nullable().optional(),
  bedekContractorName: z.string().nullable().optional(),
  bedekContractorPhone: z.string().nullable().optional(),
});

// One nullable object with plain strings inside ("" = not written), not five nullable fields: the API refuses a schema
// with more than 16 nullable fields in all.
export const BedekReadSchema = z.object({
  start: z.string().describe('First day of the warranty (usually the day the apartment was handed over by the builder). YYYY-MM-DD, or ""'),
  end: z.string().describe('Last day of the warranty. YYYY-MM-DD, or "" when no date is written'),
  months: z.number().describe("Length of the warranty in months, when a length is written and not a last day; else 0"),
  contractorName: z.string().describe('The builder or contractor responsible for repairs in the warranty, or ""'),
  contractorPhone: z.string().describe('Their phone, as written, or ""'),
});

/** What Claude is asked for: the same fields, with every one required, and the warranty as one object. */
export const ContractReadSchema = ContractFieldsSchema.omit({
  bedekStart: true,
  bedekEnd: true,
  bedekMonths: true,
  bedekContractorName: true,
  bedekContractorPhone: true,
}).extend({
  optionNoticeBefore: NoticePeriodSchema.nullable().describe(
    "How long before the end of the lease the notice must be given, when the contract writes a period and not a date",
  ),
  bedek: BedekReadSchema.nullable().describe("The builder's warranty period of the apartment (תקופת בדק / שנת בדק), or null if the document says nothing about it"),
});

export type ContractFields = z.infer<typeof ContractFieldsSchema>;
export type ContractTenant = ContractFields["tenants"][number];
export type ContractGuarantee = ContractFields["guarantees"][number];
export type GuaranteeKind = (typeof GUARANTEE_KINDS)[number];

/** Hebrew labels for guarantee kinds (UI). */
export const GUARANTEE_LABELS: Record<GuaranteeKind, string> = {
  cheque: "שיק ביטחון",
  bank: "ערבות בנקאית",
  promissory: "שטר חוב",
  deposit: "פיקדון",
  other: "אחר",
};

// ---------------------------------------------------------------------------
// The review form Li approves ("אשר ושמור"). Validated again on the server before the RPC.
// ---------------------------------------------------------------------------

const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .transform((v) => (v === "" ? null : v))
    .nullable()
    .optional()
    .transform((v) => v ?? null);

export const optionalDate = z
  .string()
  .trim()
  .refine((v) => v === "" || /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v)), "תאריך לא תקין")
  .transform((v) => (v === "" ? null : v))
  .nullable()
  .optional()
  .transform((v) => v ?? null);

export const optionalNumber = (opts: { int?: boolean }) =>
  z
    .union([z.number(), z.string().trim()])
    .nullable()
    .optional()
    .transform((v, ctx) => {
      if (v === null || v === undefined || v === "") return null;
      const n = typeof v === "number" ? v : Number(v.replace(/[,₪\s]/g, ""));
      if (!Number.isFinite(n) || n < 0 || (opts.int && !Number.isInteger(n))) {
        ctx.addIssue({ code: "custom", message: "מספר לא תקין" });
        return z.NEVER;
      }
      return n;
    });

export const ApprovedContractSchema = z
  .object({
    address: z.string().trim().min(1, "חסרה כתובת").max(200),
    city: z.string().trim().min(1, "חסרה עיר").max(100),
    unit: optionalText(50),
    ownerName: optionalText(120),
    ownerPhone: optionalText(40),
    tenants: z
      .array(
        z.object({
          name: z.string().trim().min(1, "חסר שם דייר").max(120),
          phone: optionalText(40),
        }),
      )
      .max(10),
    startDate: optionalDate,
    endDate: optionalDate,
    rent: optionalNumber({}),
    optionMonths: optionalNumber({ int: true }),
    optionNoticeDate: optionalDate,
    guarantees: z
      .array(
        z.object({
          kind: z.enum(GUARANTEE_KINDS, { message: "בחרו סוג בטוחה" }),
          amount: optionalNumber({}),
          notes: optionalText(300),
        }),
      )
      .max(10),
    bedekStart: optionalDate,
    bedekEnd: optionalDate,
    bedekContractorName: optionalText(120),
    bedekContractorPhone: optionalText(40),
  })
  .refine((f) => !f.startDate || !f.endDate || f.startDate <= f.endDate, {
    message: "תאריך הסיום לפני תאריך ההתחלה",
    path: ["endDate"],
  })
  .refine((f) => !f.bedekStart || !f.bedekEnd || f.bedekStart <= f.bedekEnd, {
    message: "סוף תקופת הבדק לפני ההתחלה",
    path: ["bedekEnd"],
  });

export type ApprovedContract = z.output<typeof ApprovedContractSchema>;

// ---------------------------------------------------------------------------
// Fault triage: a suggestion Li confirms. Categories are the tenant link's list.
// ---------------------------------------------------------------------------

export const TRIAGE_CATEGORIES = TENANT_CATEGORIES;
export const URGENCIES = ["urgent", "normal", "low"] as const;
export type Urgency = (typeof URGENCIES)[number];

export const URGENCY_LABELS: Record<Urgency, string> = {
  urgent: "דחוף",
  normal: "רגיל",
  low: "יכול לחכות",
};

export const TriageSchema = z.object({
  category: z.enum(TRIAGE_CATEGORIES).describe("The fault's category, from the list"),
  urgency: z
    .enum(URGENCIES)
    .describe("urgent = danger, water spreading, no electricity/water, locked out; normal = needs a visit soon; low = cosmetic or can wait"),
  bedek: z
    .boolean()
    .describe("true when the apartment is in its builder's warranty (bedek) period and the fault may be the builder's to fix"),
  vendorId: z.string().nullable().describe("The id of the best vendor from the given list, or null if none fits or bedek is true"),
  vendorNote: z.string().describe("One clear Hebrew sentence describing the problem for the vendor, without names or phone numbers"),
  reason: z.string().describe("Up to 15 Hebrew words: why this category and urgency"),
});
export type Triage = z.infer<typeof TriageSchema>;

/** One spoken or typed sentence → a suggested action (lib/ai/voice-command.ts). Saved only after a tap. */
export const VoiceCommandSchema = z.object({
  action: z.enum(["update_price", "open_fault", "add_apartment", "set_reminder", "unknown"]),
  propertyIds: z.array(z.string()).describe("Ids from the given list of every apartment that fits; empty if none"),
  price: z.number().nullable().describe("The new monthly price in shekels, or null"),
  category: z.enum(TENANT_CATEGORIES).nullable().describe("open_fault only, else null"),
  description: text("open_fault only: what happened, without the address"),
  address: text("add_apartment only: street and house number, without the city"),
  city: text("add_apartment only"),
  unit: text("add_apartment only: apartment number"),
  reminderText: text("set_reminder only: what to remind, without the date words"),
  dueDate: isoDate("set_reminder only"),
});
export type VoiceCommand = z.infer<typeof VoiceCommandSchema>;

/** The advertising photos of one apartment → what the reel needs to know about each (lib/ai/reel-plan.ts). */
export const REEL_ROOMS = ["living", "kitchen", "bedroom", "bathroom", "balcony", "view", "exterior", "other"] as const;
const score = (what: string) => z.number().int().describe(`${what}, 1 to 10`);
export const ReelPhotosSchema = z.object({
  photos: z.array(
    z.object({
      index: z.number().int().describe("The photo's number, as given"),
      room: z.enum(REEL_ROOMS),
      label: z.string().describe("One or two Hebrew words, for example: סלון, מטבח, חדר שינה, חדר הורים, מקלחת, מרפסת, נוף"),
      size: score("How large the room looks"),
      wow: score("How impressive the photo is as an opening shot"),
      brightness: score("How bright the photo is"),
      tidy: score("How tidy and uncluttered the room looks"),
      usable: z.boolean().describe("false if blurred, a repeat of another photo, or not of the apartment"),
    }),
  ),
});
