// The company's posts by key, and which approved one is due. Muse posts only the Facebook ones; LinkedIn is by hand.
import { PROMOTION_WEEKS, type PromotionPost } from "./posts";

export type Approval = { post_key: string; publish_on: string; posted_at: string | null };
export const facebookKey = (weekStart: string) => `facebook-${weekStart}`;

export function facebookPost(key: string): { start: string; post: PromotionPost } | null {
  const week = PROMOTION_WEEKS.find((w) => facebookKey(w.start) === key);
  return week ? { start: week.start, post: week.facebook } : null;
}

/** Today's and earlier approved posts that were not posted yet, the oldest first. */
export function duePosts(approvals: Approval[], today: string): { key: string; publishOn: string; post: PromotionPost }[] {
  return approvals
    .filter((a) => a.posted_at === null && a.publish_on <= today)
    .sort((a, b) => a.publish_on.localeCompare(b.publish_on))
    .flatMap((a) => {
      const found = facebookPost(a.post_key);
      return found ? [{ key: a.post_key, publishOn: a.publish_on, post: found.post }] : [];
    });
}
