"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireAppUser } from "@/lib/auth";
import { todayInIsrael } from "@/lib/leases/reminders";
import { facebookPost } from "@/lib/promotion/schedule";
import { createClient } from "@/lib/supabase/server";

const FAILED = "לא הצלחנו לשמור. נסו שוב.";

/** "אישור לפרסום": from its date on, the Muse link shows this post. Saving again moves the date. */
export async function approvePost(key: string, date: string): Promise<string | null> {
  await requireAppUser();
  if (typeof key !== "string" || !facebookPost(key)) return FAILED;
  if (!z.iso.date().safeParse(date).success) return "בחרו תאריך.";
  if (date < todayInIsrael()) return "התאריך כבר עבר.";
  const supabase = await createClient();
  const { error } = await supabase.from("promotion_approvals").upsert({ post_key: key, publish_on: date, posted_at: null });
  revalidatePath("/promotion");
  return error ? FAILED : null;
}

/** "ביטול האישור": the post goes back to a draft, and Muse no longer sees it. */
export async function cancelPost(key: string): Promise<string | null> {
  await requireAppUser();
  if (typeof key !== "string" || !facebookPost(key)) return FAILED;
  const supabase = await createClient();
  const { error } = await supabase.from("promotion_approvals").delete().eq("post_key", key);
  revalidatePath("/promotion");
  return error ? FAILED : null;
}
