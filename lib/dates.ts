// A day on screen is always dd/mm/yyyy (Itay, 2.1.2027). In the database and in the forms' fields it is YYYY-MM-DD.
import { todayInIsrael } from "@/lib/leases/reminders";
import { isoToIsraelLocal } from "@/lib/tickets/israel-time";

/** "2027-01-05" → "05/01/2027"; empty when there is no date. */
export function dayText(date: string | null): string {
  return date ? date.slice(0, 10).split("-").reverse().join("/") : "";
}

/** A moment (ISO) → the day it was in Israel, "05/01/2027". */
export function instantDayText(iso: string): string {
  return dayText(todayInIsrael(new Date(iso)));
}

/** A moment (ISO) → its day and hour in Israel, "05/01/2027 09:04". */
export function instantText(iso: string): string {
  const [day, time] = isoToIsraelLocal(iso).split("T");
  return `${dayText(day)} ${time}`;
}

/** The days inside a text someone wrote ("עד 31.7.2028") → dd/mm/yyyy, for showing it. What is saved stays as written. */
export function slashDates(text: string): string {
  return text.replace(/(?<![\d.-])(?:\d{1,2}\.\d{1,2}\.\d{4}|\d{4}-\d{2}-\d{2})(?![\d.-]*\d)/g, (m) => dayText(readDay(m)) || m);
}

/** "2026-02-30" is the right shape and still not a day. */
export function isDate(text: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) return false;
  const d = new Date(`${text}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === text;
}

/** What was typed, day first ("5/1/2027", "05.01.27", "05012027") → "2027-01-05". Empty → "". Not a day → null. */
export function readDay(text: string): string | null {
  const clean = text.trim();
  if (clean === "") return "";
  if (isDate(clean)) return clean;
  const m = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4}|\d{2})$/.exec(clean) ?? /^(\d{2})(\d{2})(\d{4})$/.exec(clean);
  if (!m) return null;
  const date = `${m[3].length === 2 ? `20${m[3]}` : m[3]}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}`;
  return isDate(date) ? date : null;
}

/** The field's text after a key press: a phone's number pad has no slash, so two digits bring one. */
export function typeDay(before: string, after: string): string {
  if (after.length <= before.length) return after;
  const text = after.replace(/\/{2,}/g, "/");
  return /^\d{2}(\/\d{2})?$/.test(text) ? `${text}/` : text;
}
