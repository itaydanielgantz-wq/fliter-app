// What the system knows about an apartment and its active lease, as lines of Hebrew text. "שאלה על חוזה" is answered
// from these first (Itay, 1.1.2027). Only what is filled in: a missing line means "not known", never "none".
// No ID numbers and no tenant link.

import { GUARANTEE_LABELS, type GuaranteeKind } from "@/lib/ai/schemas";
import { slashDates } from "@/lib/dates";
import { formatAddress, type AddressParts } from "@/lib/properties/address";
import { propertyFacts, type PropertyDetails } from "@/lib/properties/details";

type Money = number | string | null;
export type FactsProperty = AddressParts &
  PropertyDetails & {
    bedek_start: string | null;
    bedek_end: string | null;
    bedek_contractor_name: string | null;
    bedek_contractor_phone: string | null;
    approval_limit: Money;
    management_fee: Money;
    owners: { name: string; phone: string | null } | null;
  };
export type FactsLease = {
  start_date: string | null;
  end_date: string | null;
  rent: Money;
  option_months: number | null;
  option_notice_date: string | null;
  option_terms: string | null;
  lease_tenants: { name: string; phone: string | null }[];
  guarantees: { kind: GuaranteeKind; amount: Money; notes: string | null; returned: boolean }[];
};

/** "2027-05-31" → "31/05/2027". */
export const israeliDate = (iso: string) => iso.slice(0, 10).split("-").reverse().join("/");
const money = (v: number | string) => `${Number(v).toLocaleString("he-IL", { maximumFractionDigits: 2 })} ₪`;
const person = (p: { name: string; phone: string | null }) => `${p.name}${p.phone ? `, טלפון ${p.phone}` : ""}`;

export function savedFacts(property: FactsProperty, lease: FactsLease): string[] {
  const line = (label: string, value: string | null | undefined) => (value ? `${label}: ${value}` : null);
  const date = (v: string | null) => (v ? israeliDate(v) : null);
  const sum = (v: Money) => (v === null || v === "" ? null : money(v));
  return [
    line("כתובת הדירה", formatAddress(property)),
    property.owners && line("בעל הדירה (המשכיר)", person(property.owners)),
    ...lease.lease_tenants.map((t) => line("דייר (השוכר)", person(t))),
    line("תחילת השכירות", date(lease.start_date)),
    line("סוף השכירות", date(lease.end_date)),
    line("שכר דירה חודשי", sum(lease.rent)),
    line("אורך תקופת האופציה", lease.option_months ? `${lease.option_months} חודשים` : null),
    line("תנאי האופציה", lease.option_terms && slashDates(lease.option_terms)),
    line("מועד אחרון להודעה על מימוש האופציה", date(lease.option_notice_date)),
    ...lease.guarantees.map((g) =>
      line(
        "בטוחה",
        [GUARANTEE_LABELS[g.kind] ?? "אחר", sum(g.amount) && `סכום ${sum(g.amount)}`, g.notes, g.returned ? "הוחזרה" : "עוד לא הוחזרה"]
          .filter(Boolean)
          .join(", "),
      ),
    ),
    line("תחילת תקופת הבדק", date(property.bedek_start)),
    line("סוף תקופת הבדק", date(property.bedek_end)),
    line("קבלן הבדק", property.bedek_contractor_name),
    line("טלפון קבלן הבדק", property.bedek_contractor_phone),
    line("סף אישור של בעל הדירה לתיקון", sum(property.approval_limit)),
    line("דמי ניהול לחודש", sum(property.management_fee)),
    ...propertyFacts(property).map((f) => line(f.label, f.value)),
  ].filter((l): l is string => Boolean(l));
}
