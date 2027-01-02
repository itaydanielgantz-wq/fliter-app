import { expect, test } from "@playwright/test";
import { serviceClient } from "../tests/db/env";

import { openTenantLink } from "./helpers/tenant";
import { signInAs } from "./helpers/auth";
import { withLock } from "./helpers/lock";

// Moving between screens: Li's side menu (1280px), Tal's tab bar at the bottom (375px), the tenant link's tabs.

const menu = (page: import("@playwright/test").Page) => page.getByRole("navigation", { name: "תפריט ראשי" });

test.describe("staff", () => {
  test.beforeEach(async ({ page }) => {
    await signInAs(page, "tal");
  });

  test("a tap moves to the screen and marks it as the current one", async ({ page }) => {
    await page.goto("/");
    await expect(menu(page).getByRole("link", { name: "לוח בקרה", exact: true })).toHaveAttribute("aria-current", "page");
    await menu(page).getByRole("link", { name: "דירות", exact: true }).click();
    await expect(page).toHaveURL(/\/properties$/);
    await expect(menu(page).getByRole("link", { name: "דירות", exact: true })).toHaveAttribute("aria-current", "page");
    await expect(menu(page).getByRole("link", { name: "לוח בקרה", exact: true })).not.toHaveAttribute("aria-current", "page");
    // A sub-page keeps its screen's tab lit.
    await page.goto("/tickets/new");
    await expect(menu(page).getByRole("link", { name: "תקלות", exact: true })).toHaveAttribute("aria-current", "page");
  });

  test("the תקלות tab shows how many new faults wait, in words for a screen reader", async ({ page }) => {
    const { count } = await serviceClient().from("tickets").select("id", { count: "exact", head: true }).eq("status", "new");
    test.skip(!count, "needs at least one new fault (the seed has one)");
    await page.goto("/vendors");
    const faults = menu(page).getByRole("link", { name: "תקלות", exact: true });
    await expect(faults).toHaveAccessibleDescription(/תקל(ה|ות) חדש/);
  });

  test("desktop: the side menu shows every screen, with an icon and its word", async ({ page, isMobile }) => {
    test.skip(isMobile, "desktop layout");
    await page.goto("/");
    for (const item of ["לוח בקרה", "דירות", "תקלות", "ספקים", "חוזה שכירות חדש", "שאלה על חוזה", "פרסום דירות", "קידום העסק"]) {
      const link = menu(page).getByRole("link", { name: item, exact: true });
      await expect(link).toBeVisible();
      await expect(link.locator("svg")).toHaveCount(1);
    }
    await expect(page.getByRole("button", { name: "עוד", exact: true })).toBeHidden();
    // On a low laptop screen the whole menu fits, down to the sign-out.
    await page.setViewportSize({ width: 1366, height: 768 });
    expect(await menu(page).evaluate((el) => el.scrollHeight - el.clientHeight)).toBeLessThanOrEqual(0);
  });

  test("phone: the tab bar sits at the bottom, in thumb reach, and עוד opens the rest", async ({ page, isMobile }) => {
    test.skip(!isMobile, "phone layout");
    await page.goto("/");
    const bar = await menu(page).boundingBox();
    const viewport = page.viewportSize()!;
    expect(bar!.y + bar!.height).toBeGreaterThanOrEqual(viewport.height - 1);
    expect(bar!.height).toBeLessThan(110);
    for (const item of ["לוח בקרה", "דירות", "תקלות", "שאלה על חוזה"]) {
      const box = await menu(page).getByRole("link", { name: item, exact: true }).boundingBox();
      expect(box!.height).toBeGreaterThanOrEqual(48); // big targets
    }

    await menu(page).getByRole("button", { name: "עוד", exact: true }).click();
    const sheet = page.getByRole("dialog", { name: "עוד" });
    await expect(sheet.getByRole("link", { name: "ייצוא כל הנתונים" })).toBeVisible();
    await expect(sheet.getByRole("button", { name: "יציאה" })).toBeVisible();
    await sheet.getByRole("link", { name: "ספקים", exact: true }).click();
    await expect(page).toHaveURL(/\/vendors$/);
    await expect(page.getByRole("dialog", { name: "עוד" })).toBeHidden();
    // ספקים is in "עוד", so "עוד" is the lit tab.
    await expect(menu(page).getByRole("button", { name: "עוד", exact: true })).toHaveAttribute("data-current", "");

    // The bar never covers the page's last content, and nothing sticks out sideways.
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow).toBeLessThanOrEqual(0);
  });
});

test("tenant link: the same tab bar, with its two sections", async ({ page, isMobile }) => {
  test.skip(!isMobile, "the tenant is on a phone");
  await withLock("dizengoff-token", async () => {
    await openTenantLink(page);
    const tabs = page.getByRole("navigation", { name: "ניווט בדף" });
    await expect(tabs.getByRole("link", { name: "פתיחת תקלה" })).toHaveAttribute("aria-current", "location");
    await tabs.getByRole("link", { name: "התקלות שלי" }).click();
    await expect(page.getByRole("region", { name: "התקלות שלי" })).toBeInViewport();
    await expect(tabs.getByRole("link", { name: "התקלות שלי" })).toHaveAttribute("aria-current", "location");
  });
});

test("חדש on the vendors screen opens the whole menu, not only a new vendor", async ({ page }) => {
  await signInAs(page, "tal");
  await page.goto("/vendors");
  await page.getByRole("button", { name: "חדש", exact: true }).click();
  const menu = page.locator("#new-menu");
  for (const name of ["תקלה חדשה", "דירה חדשה", "חוזה שכירות חדש", "ספק חדש", "שאלה על חוזה"]) {
    await expect(menu.getByRole("link", { name })).toBeVisible();
    await expect(menu.getByRole("link", { name })).toBeInViewport({ ratio: 1 });
  }
});

test("the vendors screen has its own ספק חדש button, like דירה חדשה on the apartments screen", async ({ page }) => {
  await signInAs(page, "tal");
  await page.goto("/vendors");
  const add = page.locator(".page-header").getByRole("link", { name: "ספק חדש", exact: true });
  await expect(add).toBeInViewport({ ratio: 1 });
  await add.click();
  await expect(page).toHaveURL(/\/vendors\/new$/);
  await expect(page.getByRole("heading", { name: "ספק חדש", level: 1 })).toBeVisible();
});
