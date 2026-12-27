"use server";

import { revalidatePath } from "next/cache";
import { createAdminClient } from "@/lib/supabase/admin";
import { dueToday, isPostingToken } from "./data";

/** "סימון שפורסם" on the Muse page. Marks only something that the page shows today; it can change nothing else. */
export async function markPosted(token: string, kind: "apartment" | "post", id: string): Promise<void> {
  const admin = createAdminClient();
  if (typeof token !== "string" || !(await isPostingToken(admin, token))) return;
  const { apartments, posts } = await dueToday(admin);
  const posted_at = new Date().toISOString();
  if (kind === "apartment" && apartments.some((a) => a.id === id)) {
    await admin.from("listings").update({ posted_at }).eq("property_id", id);
  } else if (kind === "post" && posts.some((p) => p.key === id)) {
    await admin.from("promotion_approvals").update({ posted_at }).eq("post_key", id);
  }
  revalidatePath("/muse/[token]", "page");
}
