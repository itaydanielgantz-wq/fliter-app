import { randomUUID } from "node:crypto";
import { expect, test, type Page } from "@playwright/test";
import { addDays, todayInIsrael } from "../lib/leases/reminders";
import { serviceClient } from "../tests/db/env";
import { signInAs } from "./helpers/auth";
import { ROW_COUNTS_LOCK, withLock } from "./helpers/lock";

// Tal's screen: what stands empty, then the target, then the owners who still have to approve.

const db = serviceClient();
const region = (page: Page, name: string) => page.getByRole("region", { name, exact: true });
const digits = async (page: Page) =>
  Number((await page.locator("#home-empty .empty-amount").innerText()).replace(/\D/g, ""));

test("Tal sees the empty rent first, without scrolling, and a price given by voice changes it", async ({ page, isMobile }) => {
  test.setTimeout(90_000);
  const address = `ריקהלטל ${Math.floor(1000 + Math.random() * 9000)}`;
  await withLock(ROW_COUNTS_LOCK, async () => {
    const { data: home } = await db
      .from("properties")
      .insert({ address, city: "חולון", status: "vacant", asking_price: 6500, vacant_since: addDays(todayInIsrael(), -900) })
      .select("id")
      .single();
    try {
      await signInAs(page, "tal");
      await page.goto("/");
      const empty = region(page, "דירות פנויות");
      const before = await digits(page);
      expect(before).toBeGreaterThanOrEqual(6500);
      await expect(empty.locator(".empty-basis")).toHaveText(/^לפי /);

      const row = empty.getByRole("listitem").filter({ hasText: address });
      await expect(row).toContainText("ריקה 900 יום"); // the longest empty comes first
      await expect(row).toContainText("6,500 ₪");
      await expect(row.getByRole("link", { name: "לפרסום" })).toBeVisible();
      expect(await empty.getByRole("listitem").count()).toBeLessThanOrEqual(3);
      await expect(empty.getByRole("link", { name: /^לכל/ })).toHaveAttribute("href", "/properties?status=vacant");

      // It is said once: Tal has no third tile.
      await expect(page.locator("#home-vacant")).toHaveCount(0);
      await expect(page.locator(".dash-tiles .pop-tile")).toHaveCount(2);
      expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);

      if (!isMobile) return;
      const mic = page.getByRole("button", { name: "לדבר" });
      const micBox = (await mic.boundingBox())!;
      expect(micBox.height).toBeGreaterThanOrEqual(64);
      const amount = (await page.locator("#home-empty .empty-amount").boundingBox())!;
      expect(amount.y + amount.height).toBeLessThan(micBox.y);
      const target = (await region(page, "יעד מול ביצוע החודש").boundingBox())!;
      expect(target.y).toBeGreaterThan(amount.y);

      await mic.click();
      await page.getByLabel("המשפט שלכם").fill(`המחיר ב${address} עלה ל-7,000`);
      await page.getByRole("button", { name: "המשך" }).click();
      await page.getByLabel(/^מחיר מבוקש חדש/).fill("7000");
      await page.getByRole("button", { name: "אישור ושמירת המחיר" }).click();
      await expect(page.locator("#voice-sheet")).toContainText("המחיר החדש נשמר");
      await expect.poll(() => digits(page)).toBe(before + 500);
    } finally {
      await db.from("properties").delete().eq("id", home!.id);
    }
  });
});

test("the owner approvals have a card of their own on Tal's screen, and Li's keeps them in the list", async ({ page, isMobile }) => {
  test.setTimeout(90_000);
  const tag = randomUUID().slice(0, 8);
  await withLock(ROW_COUNTS_LOCK, async () => {
    const { data: owner } = await db.from("owners").insert({ name: `בעלים ${tag}`, phone: "0521234567" }).select("id").single();
    const { data: home } = await db
      .from("properties")
      .insert({ address: `אישור ${tag}`, city: "חולון", status: "occupied", owner_id: owner!.id })
      .select("id")
      .single();
    try {
      await db.from("tickets").insert({
        property_id: home!.id, category: "חשמל", opened_by: "staff", description: `יקרה ${tag}`,
        status: "awaiting_owner", estimated_cost: 900, urgency: "urgent",
      });
      await signInAs(page, "tal");
      await page.goto("/");
      const approvals = region(page, "מחכים לאישור בעל הדירה");
      const row = approvals.getByRole("listitem").filter({ hasText: `אישור ${tag}` });
      await expect(row).toContainText("900 ₪");
      await expect(row.locator(".btn")).toHaveCount(1);
      await expect(row.getByRole("link", { name: /^הודעה לבעל הדירה/ })).toHaveAttribute("href", /^https:\/\/wa\.me\/972521234567/);
      await expect(region(page, "לטפל היום").getByRole("listitem").filter({ hasText: `אישור ${tag}` })).toHaveCount(0);
      const y = async (name: string) => (await region(page, name).boundingBox())!.y;
      expect(await y("מחכים לאישור בעל הדירה")).toBeGreaterThan(await y("יעד מול ביצוע החודש"));
      if (isMobile) expect(await y("לטפל היום")).toBeGreaterThan(await y("מחכים לאישור בעל הדירה"));

      await signInAs(page, "li");
      await page.goto("/");
      await expect(region(page, "לטפל היום").getByRole("listitem").filter({ hasText: `אישור ${tag}` })).toHaveCount(1);
      await expect(approvals).toHaveCount(0);
      await expect(page.locator("#home-empty")).toHaveCount(0);
      await expect(page.locator(".dash-tiles .pop-tile")).toHaveCount(3);
    } finally {
      await db.from("tickets").delete().eq("property_id", home!.id);
      await db.from("properties").delete().eq("id", home!.id);
      await db.from("owners").delete().eq("id", owner!.id);
    }
  });
});
