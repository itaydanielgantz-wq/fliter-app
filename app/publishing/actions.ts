"use server";

import { randomBytes } from "node:crypto";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireAppUser } from "@/lib/auth";
import { monthlyRent } from "@/lib/dashboard/tiles";
import { todayInIsrael } from "@/lib/leases/reminders";
import { MAX_LISTING_TEXT, stageOf } from "@/lib/listings/listing";
import { scheduleIfReady, vacantListings } from "@/lib/listings/server";
import { createClient } from "@/lib/supabase/server";

// Nothing here publishes: it only decides what the Muse link shows, and when.
const Id = z.guid();
const FAILED = "לא הצלחנו לשמור. נסו שוב.";

function refresh() {
  revalidatePath("/publishing");
  revalidatePath("/");
}

/** "לקבוע מועד": the next free time, for an apartment that was ready before the queue existed. */
export async function scheduleListing(propertyId: string): Promise<string | null> {
  await requireAppUser();
  if (!Id.safeParse(propertyId).success) return FAILED;
  const slot = await scheduleIfReady(await createClient(), propertyId);
  refresh();
  return slot ? null : FAILED;
}

/**
 * "שמירה וקביעת מועד": the asked rent, for a vacant apartment that has none. Never over an amount that is already on the
 * card, which can be a sale price. With photos, the apartment then takes the next free time by itself.
 */
export async function saveAskedRent(propertyId: string, amount: string): Promise<string | null> {
  await requireAppUser();
  if (!Id.safeParse(propertyId).success || typeof amount !== "string") return FAILED;
  const digits = amount.replace(/[,\s₪]/g, "");
  const rent = /^\d+$/.test(digits) ? monthlyRent(digits) : null;
  if (rent === null) return "כתבו את שכר הדירה לחודש במספרים, למשל 5500.";
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("properties")
    .update({ asking_price: rent })
    .eq("id", propertyId)
    .eq("status", "vacant")
    .is("archived_at", null)
    .is("asking_price", null)
    .select("id");
  if (error || !data?.length) return FAILED;
  await scheduleIfReady(supabase, propertyId);
  revalidatePath("/", "layout");
  return null;
}

const Edit = z.object({
  body: z.string().trim().min(1, "כתבו את נוסח הפוסט.").max(MAX_LISTING_TEXT, "הנוסח ארוך מדי."),
  date: z.iso.date("בחרו תאריך."),
  time: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "בחרו שעה."),
});

/** Saves the time, and the text only when it was changed: an untouched text keeps following the apartment's card. */
export async function saveListing(propertyId: string, auto: string, input: { body: string; date: string; time: string }): Promise<string | null> {
  await requireAppUser();
  const read = Edit.safeParse(input);
  if (!Id.safeParse(propertyId).success) return FAILED;
  if (!read.success) return read.error.issues[0].message;
  if (read.data.date < todayInIsrael()) return "התאריך כבר עבר.";
  const body = read.data.body.replace(/\r\n/g, "\n");
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("listings")
    .update({ body: body === auto ? null : body, publish_on: read.data.date, publish_at: read.data.time })
    .eq("property_id", propertyId)
    .is("posted_at", null)
    .select("property_id");
  refresh();
  return error || !data?.length ? FAILED : null;
}

/** "פורסם" and "להחזיר לתור". An apartment goes back to the queue with a new time. */
export async function setListingPosted(propertyId: string, posted: boolean): Promise<string | null> {
  await requireAppUser();
  if (!Id.safeParse(propertyId).success || typeof posted !== "boolean") return FAILED;
  const supabase = await createClient();
  const [row] = await vacantListings(supabase, propertyId);
  if (!row?.listings) return FAILED;
  if (posted && stageOf({ photos: row.property_photos.length, asking_price: row.asking_price }, row.listings) !== "waiting") return FAILED;
  const change = posted ? { posted_at: new Date().toISOString() } : { posted_at: null, publish_on: todayInIsrael() };
  const { error } = await supabase.from("listings").update(change).eq("property_id", propertyId);
  refresh();
  return error ? FAILED : null;
}

/** "קישור חדש": the old Muse link stops working at once. */
export async function renewPostingLink(): Promise<string | null> {
  await requireAppUser();
  const supabase = await createClient();
  const { error } = await supabase.from("posting_link").update({ token: randomBytes(24).toString("hex") }).eq("id", true);
  refresh();
  return error ? FAILED : null;
}
