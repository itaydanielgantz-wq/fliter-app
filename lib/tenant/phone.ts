import { toWaNumber } from "@/lib/whatsapp/link";

/**
 * One form for a phone number, so "050-1234567", "+972 50 1234567" and "501234567" are the same phone.
 * An Israeli number becomes "972…"; a number from abroad ("+1…" or "001…") keeps its own country code.
 * Null when it is not a phone number.
 */
export function phoneKey(phone: string | null | undefined): string | null {
  if (typeof phone !== "string") return null;
  const israeli = toWaNumber(phone);
  if (israeli) return israeli;
  const compact = phone.trim().replace(/[\s\-().\u200e\u200f]/g, "");
  // A sheet can drop the leading 0.
  if (/^[1-9]\d{7,8}$/.test(compact)) return toWaNumber(`0${compact}`);
  const abroad = /^(?:\+|00)([1-9]\d{7,14})$/.exec(compact);
  return abroad && !abroad[1].startsWith("972") ? abroad[1] : null;
}

/** The typed phone's key when it belongs to one of the lease's tenants, otherwise null. */
export function matchTenantPhone(typed: string, tenantPhones: readonly (string | null)[]): string | null {
  const key = phoneKey(typed);
  return key && tenantPhones.some((p) => phoneKey(p) === key) ? key : null;
}
