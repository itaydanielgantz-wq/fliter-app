import path from "node:path";
import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import { PRIVATE_BUCKET, SEED_PROPERTIES, SEED_VENDORS } from "../tests/fixtures/seed";
import { serviceClient } from "../tests/db/env";
import { signInAs } from "./helpers/auth";
import { pickApartment } from "./helpers/apartment";
import { withLock } from "./helpers/lock";

// A fault opened by phone on an apartment in its bedek period: the contractor's banner shows, and the messages to the
// contractor and to a vendor carry a link that opens the fault's photos without a sign-in, until the fault closes.

const PHOTO = path.join(__dirname, "fixtures", "photo.jpg");
const LINK = /http:\/\/localhost:3100\/f\/[0-9a-f]{48}/;

test("the vendor and the bedek contractor get a link to the fault's photos", async ({ page, browser, isMobile }) => {
  test.setTimeout(90_000);
  await signInAs(page, isMobile ? "tal" : "li");
  const db = serviceClient();
  const description = `רטיבות בקיר ${randomUUID()}`;
  await withLock("dizengoff-token", async () => {
    try {
      await page.goto("/tickets/new");
      await pickApartment(page.getByLabel("דירה", { exact: true }), SEED_PROPERTIES.dizengoff.id);
      await page.getByRole("radio", { name: "אחר" }).check();
      await page.getByLabel("מה קרה?").fill(description);
      await page.getByLabel(/תמונות/).setInputFiles([PHOTO, PHOTO]);
      await page.getByRole("button", { name: "פתיחת התקלה" }).click();
      await expect(page).toHaveURL(/\/tickets\/[0-9a-f-]{36}$/);

      const bedek = page.getByRole("note", { name: "תקופת בדק" });
      await expect(bedek).toContainText(SEED_PROPERTIES.dizengoff.bedekContractorName);
      await expect(bedek.getByRole("textbox")).toHaveValue(LINK);

      const vendor = page.getByRole("region", { name: "שליחה לספק" });
      await vendor.getByLabel("ספק", { exact: true }).selectOption({ label: SEED_VENDORS.yossi.name });
      const href = (await vendor.getByRole("link", { name: /שלח בוואטסאפ/ }).getAttribute("href"))!;
      const link = LINK.exec(new URL(href).searchParams.get("text")!)![0];

      // The vendor's phone: no session.
      const context = await browser.newContext({ viewport: { width: 375, height: 812 } });
      const visitor = await context.newPage();
      await visitor.goto(link);
      const images = visitor.getByRole("img", { name: /של התקלה/ });
      await expect(images).toHaveCount(2);
      await expect.poll(() => images.first().evaluate((i) => (i as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);
      expect(await visitor.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
      await expect(visitor.locator("body")).not.toContainText(description); // only the photos

      await db.from("tickets").update({ status: "closed", closed_at: new Date().toISOString() }).eq("description", description);
      await visitor.reload();
      await expect(visitor.getByText("התמונות כבר לא זמינות")).toBeVisible();
      await expect(images).toHaveCount(0);
      await visitor.goto(link.replace(/.{48}$/, "0".repeat(48)));
      await expect(visitor.getByText("התמונות כבר לא זמינות")).toBeVisible();
      await context.close();
    } finally {
      const { data } = await db.from("tickets").select("id, ticket_photos(path)").eq("description", description);
      for (const t of data ?? []) {
        const paths = (t.ticket_photos as { path: string }[]).map((p) => p.path);
        if (paths.length) await db.storage.from(PRIVATE_BUCKET).remove(paths);
        await db.from("tickets").delete().eq("id", t.id);
      }
    }
  });
});
