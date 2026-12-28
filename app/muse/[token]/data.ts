import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { todayInIsrael } from "@/lib/leases/reminders";
import { isDue, listingText, publicArea, stageOf } from "@/lib/listings/listing";
import { vacantListings } from "@/lib/listings/server";
import { reelSource } from "@/lib/reel/reel";
import { duePosts, type Approval } from "@/lib/promotion/schedule";

/** Muse has no session: the token is the only gate. */
export async function isPostingToken(admin: SupabaseClient, token: string): Promise<boolean> {
  if (!/^[0-9a-f]{48}$/.test(token)) return false;
  const { data } = await admin.from("posting_link").select("id").eq("token", token).maybeSingle();
  return data !== null;
}

/**
 * What to post today. Public to whoever has the link, so it takes only what goes into the post: never the house number,
 * the unit, the owner, a tenant or the notes.
 */
export async function dueToday(admin: SupabaseClient) {
  const today = todayInIsrael();
  const [rows, { data: approvals }] = await Promise.all([
    vacantListings(admin),
    admin.from("promotion_approvals").select("post_key, publish_on, posted_at"),
  ]);
  const apartments = rows
    .filter(
      (r) =>
        r.listings &&
        isDue(r.listings, today) &&
        stageOf({ photos: r.property_photos.length, asking_price: r.asking_price }, r.listings) === "waiting",
    )
    .sort((a, b) => a.listings!.publish_at.localeCompare(b.listings!.publish_at))
    .map((r) => ({
      id: r.id,
      area: publicArea(r),
      at: r.listings!.publish_at.slice(0, 5),
      text: r.listings!.body ?? listingText(r),
      photos: r.property_photos.map((p) => p.path),
      // An old reel (another rent, other photos) is not given out.
      video: r.reels && r.reels.made_from === reelSource(r, r.property_photos.map((p) => p.path)) ? r.reels.path : null,
    }));
  return { today, apartments, posts: duePosts((approvals ?? []) as Approval[], today) };
}
