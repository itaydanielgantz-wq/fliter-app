import { revalidatePath } from "next/cache";
import { z } from "zod";
import { planReel } from "@/lib/ai/reel-plan";
import { vacantListings } from "@/lib/listings/server";
import { MIN_REEL_PHOTOS } from "@/lib/reel/limits";
import { fallbackPlan, reelSource, reelTexts } from "@/lib/reel/reel";
import { readPhoto, renderReel } from "@/lib/reel/render";
import { createClient } from "@/lib/supabase/server";

// "יצירת סרטון": makes the apartment's reel from its advertising photos and keeps it in the private bucket.
// It takes about a minute, so it is a route handler with its own time limit and not a Server Action.
// Nothing is published: the reel only shows on "פרסום דירות" and on the Muse link.
export const maxDuration = 300;

const Id = z.guid();
/** The reel shows up to 8 photos; Claude picks them from the first 20. */
const MAX_READ = 20;

function json(body: unknown, status = 200): Response {
  return Response.json(body, { status, headers: { "Cache-Control": "no-store" } });
}

export async function POST(request: Request, { params }: { params: Promise<{ propertyId: string }> }): Promise<Response> {
  // Same-origin only: a POST from another site is refused even before the session is looked at.
  const origin = request.headers.get("origin");
  if (origin && origin !== new URL(request.url).origin) return json({ error: "forbidden" }, 403);

  const supabase = await createClient();
  const { data: claims } = await supabase.auth.getClaims();
  if (!claims?.claims?.sub) return json({ error: "unauthorized" }, 401);
  const { data: isAppUser } = await supabase.rpc("is_app_user");
  if (isAppUser !== true) return json({ error: "unauthorized" }, 401);

  const id = Id.safeParse((await params).propertyId);
  if (!id.success) return json({ error: "הדירה לא נמצאה." }, 404);

  const bucket = supabase.storage.from("private");
  const saved: string[] = [];
  try {
    const [row] = await vacantListings(supabase, id.data);
    if (!row) return json({ error: "הדירה לא נמצאה או שכבר אינה פנויה." }, 404);
    const texts = reelTexts(row);
    if (!texts) return json({ error: "חסר שכר מבוקש בכרטיס הדירה." }, 400);
    const paths = row.property_photos.map((p) => p.path);
    if (paths.length < MIN_REEL_PHOTOS) return json({ error: `צריך לפחות ${MIN_REEL_PHOTOS} תמונות.` }, 400);

    const read = await Promise.all(
      paths.slice(0, MAX_READ).map(async (path) => {
        const { data } = await bucket.download(path);
        return data ? readPhoto(Buffer.from(await data.arrayBuffer())) : null;
      }),
    );
    const photos = read.filter((p) => p !== null);
    if (photos.length < MIN_REEL_PHOTOS) return json({ error: "לא הצלחנו לקרוא מספיק תמונות. העלו אותן שוב כ-JPG." }, 422);

    const small = await Promise.all(photos.map((p) => readPhoto(p, 512)));
    const plan = (await planReel(small.map((s, i) => s ?? photos[i]))) ?? fallbackPlan(photos.length);
    const reel = await renderReel({
      ...texts,
      hook: photos[plan.hook],
      cover: photos[plan.cover],
      shots: plan.order.map((o) => ({ image: photos[o.index], label: o.label })),
    });

    const name = `reels/${id.data}/${crypto.randomUUID()}`;
    const files = [
      { path: `${name}.mp4`, body: reel.video, contentType: "video/mp4" },
      { path: `${name}.jpg`, body: reel.cover, contentType: "image/jpeg" },
    ];
    for (const f of files) {
      const { error } = await bucket.upload(f.path, f.body, { contentType: f.contentType });
      if (error) throw new Error("upload");
      saved.push(f.path);
    }
    const { error } = await supabase.from("reels").upsert({
      property_id: id.data,
      path: files[0].path,
      cover_path: files[1].path,
      made_from: reelSource(row, paths),
      created_at: new Date().toISOString(),
    });
    if (error) throw new Error(`save ${error.code}`);
    // The reel this one replaces. If this fails, an unused file stays in the bucket.
    if (row.reels) await bucket.remove([row.reels.path, row.reels.cover_path]);
  } catch (error) {
    console.error(`[reel] failed: ${error instanceof Error ? error.message : "unknown"}`);
    if (saved.length) await bucket.remove(saved);
    return json({ error: "יצירת הסרטון נכשלה. נסו שוב בעוד רגע." }, 500);
  }
  revalidatePath("/publishing");
  return json({ ok: true });
}
