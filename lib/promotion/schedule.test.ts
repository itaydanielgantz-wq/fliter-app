import { expect, it } from "vitest";
import { duePosts } from "./schedule";

it("duePosts: only approved, known, unposted posts whose day came, the oldest first", () => {
  const a = (post_key: string, publish_on: string, posted_at: string | null = null) => ({ post_key, publish_on, posted_at });
  const due = duePosts(
    [
      a("facebook-2027-01-10", "2026-12-27"),
      a("facebook-2027-01-03", "2026-12-26"),
      a("facebook-2027-01-17", "2026-12-28"),
      a("facebook-2027-01-24", "2026-12-20", "2026-12-20T08:00:00Z"),
      a("facebook-1999-01-01", "2026-12-20"),
    ],
    "2026-12-27",
  );
  expect(due.map((d) => d.key)).toEqual(["facebook-2027-01-03", "facebook-2027-01-10"]);
});
