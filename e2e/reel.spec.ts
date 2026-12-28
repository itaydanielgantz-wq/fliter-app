import { expect, test } from "@playwright/test";
import sharp from "sharp";
import { todayInIsrael } from "../lib/leases/reminders";
import { serviceClient } from "../tests/db/env";
import { signInAs } from "./helpers/auth";
import { acquireLock, ROW_COUNTS_LOCK } from "./helpers/lock";

// The apartment's reel: photos → video → saved to the device and given to Muse, until the card changes.
test("five photos become a reel that Muse gets, and a new rent takes it back", async ({ page, browser, isMobile }, info) => {
  test.setTimeout(180_000); // it renders a video, and may wait for the lock
  const release = await acquireLock(ROW_COUNTS_LOCK); // it adds an apartment for a moment
  const db = serviceClient();
  const bucket = db.storage.from("private");
  const street = `רחוב הסרטון ${info.project.name === "mobile" ? "הנייד" : "הרחב"}`;
  const { data } = await db
    .from("properties")
    .insert({ address: `${street} 77`, city: "חולון", status: "vacant", asking_price: 6500, rooms: 3 })
    .select("id")
    .single();
  const id = data!.id as string;
  const addPhotos = async (from: number, to: number) => {
    for (let i = from; i <= to; i++) {
      const path = `photos/${id}/${i}.jpg`;
      const body = await sharp({ create: { width: 90, height: 160, channels: 3, background: { r: 40 * i, g: 120, b: 160 } } }).jpeg().toBuffer();
      await bucket.upload(path, body, { contentType: "image/jpeg" });
      await db.from("property_photos").insert({ property_id: id, path, kind: "listing" });
    }
  };
  try {
    await addPhotos(1, 4);
    await db.from("listings").insert({ property_id: id, publish_on: todayInIsrael(), publish_at: "10:00" });
    await signInAs(page, "tal");
    await page.goto("/publishing");
    const card = page.getByRole("article", { name: new RegExp(street) });
    await expect(card).toContainText("עוד תמונה אחת ואפשר ליצור סרטון.");
    await addPhotos(5, 5);
    await page.reload();

    const make = card.getByRole("button", { name: "יצירת סרטון מהתמונות" });
    await expect(async () => {
      await make.click(); // right after a load the page may not listen yet
      await expect(card).toContainText("מכין את הסרטון", { timeout: 2_000 });
    }).toPass();
    const video = card.locator("video");
    await expect(video).toBeVisible({ timeout: 90_000 });
    expect(await video.evaluate((v: HTMLVideoElement) => new Promise((ok) => {
      v.onloadedmetadata = () => ok([v.videoWidth, v.videoHeight]);
      v.onerror = () => ok("error");
      v.load();
      v.preload = "metadata";
    }))).toEqual([1080, 1920]);
    if (isMobile) expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
    else {
      const download = page.waitForEvent("download");
      await card.getByRole("button", { name: "שמירת הסרטון" }).click();
      expect((await download).suggestedFilename()).toMatch(/\.mp4$/);
    }

    const { data: link } = await db.from("posting_link").select("token").single();
    const muse = await (await browser.newContext()).newPage(); // signed out
    await muse.goto(`/muse/${link!.token}`);
    const seen = muse.getByRole("article", { name: new RegExp(street) });
    const file = await muse.request.get((await seen.getByRole("link", { name: "סרטון של הדירה" }).getAttribute("href"))!);
    expect(file.headers()["content-type"]).toBe("video/mp4");

    await db.from("properties").update({ asking_price: 6900 }).eq("id", id);
    await muse.reload();
    await expect(seen).toContainText("6,900 ₪");
    await expect(seen.getByRole("link", { name: "סרטון של הדירה" })).toHaveCount(0);
    await page.reload();
    await expect(card).toContainText("Muse לא מקבל אותו");
    await muse.context().close();
  } finally {
    const { data: reel } = await db.from("reels").select("path, cover_path").eq("property_id", id).maybeSingle();
    await bucket.remove([1, 2, 3, 4, 5].map((i) => `photos/${id}/${i}.jpg`).concat(reel ? [reel.path, reel.cover_path] : []));
    await db.from("property_photos").delete().eq("property_id", id);
    await db.from("properties").delete().eq("id", id);
    release();
  }
});

test("a signed-out visitor can't make a reel", async ({ request }) => {
  const res = await request.post("/api/reels/00000000-0000-4000-8000-000000000001", { maxRedirects: 0 });
  expect(res.status()).toBe(401);
});
