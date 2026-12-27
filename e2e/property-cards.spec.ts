import { readFileSync } from "node:fs";
import path from "node:path";
import { expect, test } from "@playwright/test";
import { PRIVATE_BUCKET } from "../tests/fixtures/seed";
import { serviceClient } from "../tests/db/env";
import { signInAs } from "./helpers/auth";
import { acquireLock, ROW_COUNTS_LOCK } from "./helpers/lock";

const PHOTO = readFileSync(path.join(__dirname, "fixtures", "photo.jpg"));

test("an apartment card shows the cover photo in place of the icon, and keeps the icon without photos", async ({ page, isMobile }, info) => {
  test.setTimeout(120_000); // it may wait for the lock
  const release = await acquireLock(ROW_COUNTS_LOCK); // it adds two apartments for a moment
  const db = serviceClient();
  const street = `רחוב הכרטיס ${info.project.name === "mobile" ? "הנייד" : "הרחב"}`;
  const { data } = await db
    .from("properties")
    .insert([1, 2].map((n) => ({ address: `${street} ${n}`, city: "חולון", status: "occupied" })))
    .select("id, address");
  const id = data!.find((p) => p.address.endsWith("1"))!.id as string;
  const paths = ["cover", "newer"].map(() => `photos/${id}/${crypto.randomUUID()}.jpg`);
  try {
    for (const p of paths) expect((await db.storage.from(PRIVATE_BUCKET).upload(p, PHOTO, { contentType: "image/jpeg" })).error).toBeNull();
    const { error } = await db.from("property_photos").insert([
      { property_id: id, path: paths[0], kind: "listing", taken_at: "2024-01-01T10:00:00Z", is_cover: true },
      { property_id: id, path: paths[1], kind: "listing", taken_at: "2026-01-01T10:00:00Z", is_cover: false },
    ]);
    expect(error).toBeNull();

    await signInAs(page, "li");
    await page.goto("/properties?view=cards");
    const card = (n: number) => page.locator(".property-card").filter({ hasText: `${street} ${n}` });
    const img = card(1).locator(".property-photo img");
    await img.scrollIntoViewIfNeeded();
    await expect(img).toHaveAttribute("src", new RegExp(`/object/sign/private/${paths[0]}\\?token=`));
    await expect.poll(() => img.evaluate((el: HTMLImageElement) => el.naturalWidth)).toBeGreaterThan(0);
    await expect(card(2).locator("img")).toHaveCount(0);
    await expect(card(2).locator(".property-photo .icon")).toBeVisible();

    // The photo fills exactly the icon's area, and both cards keep the same top.
    const size = (n: number) => card(n).locator(".property-photo").evaluate((el) => [el.clientWidth, el.clientHeight]);
    expect(await img.evaluate((el) => [el.clientWidth, el.clientHeight])).toEqual(await size(1));
    expect(await size(1)).toEqual(await size(2));
    if (isMobile) expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
  } finally {
    await db.storage.from(PRIVATE_BUCKET).remove(paths);
    await db.from("properties").delete().in("id", data!.map((p) => p.id));
    release();
  }
});
