// What the confirm screen sends → checked fields, or what is wrong. Pure, so it is unit-tested.
import { z } from "zod";
import { readMoney } from "@/lib/forms/money";

export const MAX_REMINDER = 300;
const Id = z.uuid();
const isDay = (d: string) => z.iso.date().safeParse(d).success;

export function readNewPrice(input: { propertyId: string; price: string }):
  | { ok: true; propertyId: string; price: number }
  | { ok: false; message: string } {
  if (!Id.safeParse(input.propertyId).success) return { ok: false, message: "בחרו דירה." };
  const price = readMoney(input.price);
  if (!price) return { ok: false, message: "כתבו את המחיר החדש במספרים, למשל 5500." };
  return { ok: true, propertyId: input.propertyId, price };
}

export function readReminder(input: { text: string; dueDate: string; propertyId: string }, today: string):
  | { ok: true; text: string; dueDate: string; propertyId: string | null }
  | { ok: false; message: string } {
  const text = input.text.trim();
  if (!text) return { ok: false, message: "כתבו מה להזכיר." };
  if (text.length > MAX_REMINDER) return { ok: false, message: "התזכורת ארוכה מדי." };
  if (!isDay(input.dueDate)) return { ok: false, message: "בחרו תאריך לתזכורת." };
  if (input.dueDate < today) return { ok: false, message: "התאריך של התזכורת כבר עבר." };
  if (input.propertyId && !Id.safeParse(input.propertyId).success) return { ok: false, message: "בחרו דירה מהרשימה." };
  return { ok: true, text, dueDate: input.dueDate, propertyId: input.propertyId || null };
}
