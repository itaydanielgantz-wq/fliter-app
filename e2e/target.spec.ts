import { expect, test } from "@playwright/test";
import { serviceClient } from "../tests/db/env";
import { SEED_PROPERTIES } from "../tests/fixtures/seed";
import { signInAs } from "./helpers/auth";
import { ROW_COUNTS_LOCK, withLock } from "./helpers/lock";

// Each has a morning screen (Task 16): Tal's opens with the month's target, Li's has none. Recurring faults on both.

const db = serviceClient();

test("Tal sets a target and sees it against what there is; Li's screen has no target", async ({ page, isMobile }) => {
  test.setTimeout(90_000);
  await withLock("monthly-target", async () => {
    const clear = () => db.from("monthly_targets").delete().gte("month", "2000-01-01");
    await clear();
    try {
      await signInAs(page, "tal");
      await page.goto("/");
      const panel = page.getByRole("region", { name: "יעד מול ביצוע החודש" });
      await expect(panel).toContainText("עוד לא נקבע יעד");
      // The target comes first, then the work and the income chart (side by side on a desktop).
      const top = async (name: string) => (await page.getByRole("region", { name }).boundingBox())!.y;
      expect(await top("לטפל היום")).toBeGreaterThan((await panel.boundingBox())!.y);
      if (isMobile) expect(await top("הכנסה צפויה לפי חודש")).toBeGreaterThan(await top("לטפל היום"));
      await panel.getByRole("link", { name: "קביעת יעד" }).click();

      await page.getByLabel("שכר דירה צפוי").fill("הרבה");
      await page.getByRole("button", { name: "שמירת היעד" }).click();
      await expect(page.locator(".notice-error")).toContainText("במספרים");
      await expect(page.getByLabel("שכר דירה צפוי")).toHaveValue("הרבה"); // what was typed stays
      await page.getByLabel("שכר דירה צפוי").fill("1,000,000");
      await page.getByRole("button", { name: "שמירת היעד" }).click();

      await expect(page).toHaveURL(/\/(#home-target)?$/);
      const rent = panel.getByRole("listitem").filter({ hasText: "שכר דירה צפוי" });
      await expect(rent).toContainText("1,000,000");
      await expect(rent).toContainText("%");
      await expect(panel.getByRole("listitem").filter({ hasText: "דמי ניהול" })).toContainText("עוד לא נקבע יעד");
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth),
      ).toBeLessThanOrEqual(0);

      await signInAs(page, "li");
      await page.goto("/");
      await expect(page.getByRole("region", { name: "לטפל היום" })).toBeVisible();
      await expect(panel).toHaveCount(0);
    } finally {
      await clear();
    }
  });
});

test("a fault that came back three times shows under recurring faults, for both", async ({ page }) => {
  test.setTimeout(90_000);
  await withLock(ROW_COUNTS_LOCK, async () => {
    const category = "אחר";
    const { data: property } = await db
      .from("properties")
      .insert({
        address: `חוזרת ${test.info().project.name}`,
        city: SEED_PROPERTIES.herzl.city,
        status: "vacant",
      })
      .select("id")
      .single();
    try {
      const { data: rows } = await db
        .from("tickets")
        .insert(
          [60, 30, 1].map((d) => ({
            property_id: property!.id,
            category,
            status: "closed",
            opened_by: "staff",
            created_at: new Date(Date.now() - d * 86_400_000).toISOString(),
            closed_at: new Date().toISOString(),
          })),
        )
        .select("id, created_at");
      const last = rows!.sort((a, b) => b.created_at.localeCompare(a.created_at))[0];
      for (const who of ["tal", "li"] as const) {
        await signInAs(page, who);
        await page.goto("/");
        const row = page
          .getByRole("region", { name: "תקלות חוזרות" })
          .getByRole("listitem")
          .filter({ hasText: `חוזרת ${test.info().project.name}` });
        await expect(row).toContainText("3 פעמים ב-90 יום");
        await expect(row.getByRole("link")).toHaveAttribute("href", `/tickets/${last.id}`);
      }
    } finally {
      await db.from("tickets").delete().eq("property_id", property!.id);
      await db.from("properties").delete().eq("id", property!.id);
    }
  });
});

test("the year's target is set once and always shows on the income card, for both", async ({ page, isMobile }) => {
  test.setTimeout(90_000);
  await withLock("yearly-target", async () => {
    const clear = () => db.from("yearly_targets").delete().gte("year", 2000);
    await clear();
    try {
      await signInAs(page, isMobile ? "tal" : "li");
      await page.goto("/");
      const goal = page.getByRole("group", { name: /^יעד שנתי/ });
      await expect(goal).toContainText("עוד לא נקבע יעד");
      await goal.getByRole("link", { name: "קביעת יעד שנתי" }).click();

      await page.getByLabel("יעד הכנסה לשנה (₪)").fill("הרבה");
      await page.getByRole("button", { name: "שמירת יעד שנתי" }).click();
      await expect(page.locator(".notice-error")).toContainText("במספרים");
      await page.getByLabel("יעד הכנסה לשנה (₪)").fill("30,000,000");
      await page.getByRole("button", { name: "שמירת יעד שנתי" }).click();

      await expect(page).toHaveURL(/\/(#home-chart)?$/);
      await expect(goal).toContainText("30,000,000");
      await expect(goal).toContainText("חסרים");
      await expect(goal.getByRole("link", { name: "עדכון היעד השנתי" })).toBeVisible();
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth),
      ).toBeLessThanOrEqual(0);
    } finally {
      await clear();
    }
  });
});
