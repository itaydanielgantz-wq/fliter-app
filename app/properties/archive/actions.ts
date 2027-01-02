"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { requireAppUser } from "@/lib/auth";
import { scheduleIfReady } from "@/lib/listings/server";
import { createClient } from "@/lib/supabase/server";

// "סיום ניהול" (migration 0026). Every call uses the RLS client; the database checks each step again.

const Id = z.guid();
const BUCKET = "private";
const FILES_AT_ONCE = 500;

export type ArchiveState = { message: string } | null;

/** Moves the chosen apartments to the archive: all of them, or none. */
export async function archiveApartments(_prev: ArchiveState, formData: FormData): Promise<ArchiveState> {
  await requireAppUser();
  const ids = z.array(Id).min(1).safeParse([...new Set(formData.getAll("property"))]);
  if (!ids.success) return { message: "בחרו לפחות דירה אחת." };
  const supabase = await createClient();
  const { error } = await supabase.rpc("archive_properties", { p_ids: ids.data });
  if (error) {
    console.error("[archiveApartments] failed:", error.code ?? "unknown");
    return { message: "לא הצלחנו להעביר לארכיון. רעננו את הדף ונסו שוב." };
  }
  revalidatePath("/", "layout");
  redirect(`/properties/archive?moved=${ids.data.length}`);
}

/** "החזרה לניהול": the apartment and its contract are back as they were, and a vacant one returns to the posting queue. */
export async function restoreApartment(propertyId: string): Promise<ArchiveState> {
  await requireAppUser();
  const id = Id.safeParse(propertyId);
  const supabase = await createClient();
  const { error } = id.success ? await supabase.rpc("restore_property", { p_id: id.data }) : { error: { code: "id" } };
  if (error) return { message: "לא הצלחנו להחזיר את הדירה. נסו שוב." };
  await scheduleIfReady(supabase, propertyId);
  revalidatePath("/", "layout");
  redirect(`/properties/${propertyId}?restored=1`);
}

/** "מחיקה לצמיתות": the admin only. Files first, so a failure leaves the rows that say where the rest of them are. */
export async function deleteApartment(propertyId: string): Promise<ArchiveState> {
  const user = await requireAppUser();
  if (!user.isAdmin) return { message: "רק מנהל המערכת יכול למחוק לצמיתות." };
  const failed = { message: "המחיקה לא הושלמה. נסו שוב." };
  const id = Id.safeParse(propertyId);
  if (!id.success) return failed;
  const supabase = await createClient();
  const { data: property } = await supabase
    .from("properties")
    .select("id")
    .eq("id", id.data)
    .not("archived_at", "is", null)
    .maybeSingle();
  if (!property) return { message: "הדירה לא נמצאת בארכיון. רעננו את הדף." };

  const { data: files, error: filesError } = await supabase.rpc("archived_property_files", { p_id: id.data });
  if (filesError || !Array.isArray(files)) return failed;
  for (let i = 0; i < files.length; i += FILES_AT_ONCE) {
    const { error } = await supabase.storage.from(BUCKET).remove((files as string[]).slice(i, i + FILES_AT_ONCE));
    if (error) return failed;
  }
  const { error } = await supabase.rpc("delete_archived_property", { p_id: id.data });
  if (error) {
    console.error("[deleteApartment] failed:", error.code ?? "unknown");
    return failed;
  }
  revalidatePath("/", "layout");
  redirect("/properties/archive?deleted=1");
}
