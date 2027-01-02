// Fixed Hebrew WhatsApp messages, signed "טל ולי". Each is a pure function; Li can still edit the text
// in the SendWhatsApp box before opening it.

import { formatAddress } from "@/lib/properties/address";

const SIGNATURE = "טל ולי";

function lines(...parts: (string | null | false | undefined)[]): string {
  return parts.filter((p): p is string => typeof p === "string").join("\n");
}

/** wa.me can't attach files, so the photos go as a link that opens without a sign-in (app/f/[token]). */
function photoLines(url: string | null | undefined): (string | null)[] {
  return url ? ["תמונות של התקלה:", url] : [];
}

export function vendorMessage({
  vendorName,
  address,
  unit,
  city,
  description,
  tenantName,
  tenantPhone,
  photosUrl,
}: {
  vendorName: string;
  address: string;
  unit?: string | null;
  city?: string | null;
  description: string;
  tenantName: string;
  tenantPhone: string;
  photosUrl?: string | null;
}): string {
  return lines(
    `היי ${vendorName}, מה שלומך?`,
    "יש לנו תקלה ונשמח שתטפל בה:",
    `כתובת: ${formatAddress({ address, unit, city })}`,
    `מה קרה: ${description}`,
    ...photoLines(photosUrl),
    `הדייר/ת: ${tenantName}, טלפון ${tenantPhone}`,
    "אפשר לתאם איתם ישירות, ותעדכן אותנו מתי אתה מגיע ומה המחיר המשוער.",
    "תודה רבה!",
    SIGNATURE,
  );
}

export function tenantArrivalMessage({
  tenantName,
  vendorName,
  when,
}: {
  tenantName: string;
  vendorName: string;
  when: string;
}): string {
  return lines(
    `היי ${tenantName},`,
    `${vendorName} יגיע לטפל בתקלה ב${when}.`,
    "אם הזמן לא מתאים, כתבו לנו ונתאם מחדש.",
    "תודה על הסבלנות!",
    SIGNATURE,
  );
}

export function ownerApprovalMessage({
  ownerName,
  address,
  description,
  estimatedCost,
}: {
  ownerName: string;
  address: string;
  description: string;
  estimatedCost: number;
}): string {
  const cost = `${estimatedCost.toLocaleString("he-IL")} ₪`;
  return lines(
    `שלום ${ownerName},`,
    `בדירה ב${address} יש תקלה: ${description}.`,
    `הספק מעריך את העלות בכ-${cost}.`,
    "נשמח לאישור שלך כדי שנתקדם.",
    "תודה!",
    SIGNATURE,
  );
}

export function bedekContractorMessage({
  contractorName,
  address,
  description,
  photosUrl,
}: {
  contractorName: string;
  address: string;
  description: string;
  photosUrl?: string | null;
}): string {
  return lines(
    `שלום ${contractorName},`,
    `בדירה ב${address}, שנמצאת בתקופת הבדק, התגלתה תקלה: ${description}.`,
    ...photoLines(photosUrl),
    "נשמח שתתאמו הגעה לתיקון במסגרת הבדק.",
    "תודה!",
    SIGNATURE,
  );
}

/** A short generic opener for the vendor book's "שלח הודעה". */
export function vendorGreetingMessage({ vendorName }: { vendorName: string }): string {
  return lines(`היי ${vendorName}, מה שלומך?`, "רצינו לבדוק איתך משהו לגבי אחת הדירות שלנו.", SIGNATURE);
}

/** "Do you want to renew?" to the tenant, 90 or 60 days before the lease ends. */
export function renewalMessage({
  tenantName,
  address,
  unit,
  city,
  endDate,
}: {
  tenantName: string;
  address: string;
  unit?: string | null;
  city?: string | null;
  /** Already formatted for reading, e.g. "06/03/2027". */
  endDate: string;
}): string {
  return lines(
    `היי ${tenantName}, מה שלומך?`,
    `החוזה על הדירה ב${formatAddress({ address, unit, city })} מסתיים ב-${endDate}.`,
    "רצינו לשאול אם אתם מעוניינים להמשיך לגור בדירה ולחדש את החוזה?",
    "נשמח לתשובה בימים הקרובים כדי שנספיק להתארגן.",
    "תודה!",
    SIGNATURE,
  );
}

/** A short hello to the tenant, for a quick WhatsApp from the apartment card. */
export function tenantGreetingMessage({ tenantName }: { tenantName: string }): string {
  return lines(`היי ${tenantName}, מה שלומך?`, SIGNATURE);
}

/** The tenant's own link, where they report a fault and follow their faults. */
export function tenantLinkMessage({
  tenantName,
  address,
  unit,
  city,
  url,
}: {
  tenantName: string;
  address: string;
  unit?: string | null;
  city?: string | null;
  url: string;
}): string {
  return lines(
    `היי ${tenantName}, מה שלומך?`,
    `זה הקישור האישי שלך לדירה ב${formatAddress({ address, unit, city })}:`,
    url,
    "דרכו אפשר לפתוח תקלה, לצרף תמונה ולראות מה קורה איתה.",
    "בכניסה הראשונה מקלידים את מספר הטלפון שלך ובוחרים קוד אישי של 6 ספרות. בכניסות הבאות נכנסים עם המספר והקוד.",
    "שמרו אותו אצלכם. תודה!",
    SIGNATURE,
  );
}
