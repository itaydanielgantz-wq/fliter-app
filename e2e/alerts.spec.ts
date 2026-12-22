import { randomUUID } from "node:crypto";
import { expect, test, type Page } from "@playwright/test";
import { SEED_PROPERTIES, SEED_TICKETS } from "../tests/fixtures/seed";
import { serviceClient } from "../tests/db/env";
import { signInAs } from "./helpers/auth";

// Alerts (Task 14): the bell per person, the notice while the app is open, and "לא טופלה שבוע".

const db = serviceClient();
const bell = (page: Page) => page.locator(".topbar-bell");

/** A fault on the vacant herzl apartment, removed at the end. */
async function withFault(status: string, run: (description: string) => Promise<void>) {
  const description = `התראה ${randomUUID()}`;
  try {
    await db.from("tickets").insert({
      property_id: SEED_PROPERTIES.herzl.id, category: "אחר", description, status, estimated_cost: 900, opened_by: "staff",
    });
    await run(description);
  } finally {
    await db.from("tickets").delete().eq("description", description);
  }
}

test("Tal's bell opens the faults that wait for an owner; Li's opens the new ones", async ({ page }) => {
  await withFault("awaiting_owner", async (description) => {
    await signInAs(page, "tal");
    await page.goto("/");
    await expect(bell(page)).toHaveAccessibleName(/^תקלות שמחכות לאישור בעל הדירה: [1-9]/);
    await bell(page).click();
    await expect(page).toHaveURL(/\/tickets\?status=awaiting_owner$/);
    const row = page.getByRole("table").getByRole("row").filter({ hasText: description });
    await expect(row.locator(".status-awaiting_owner")).toHaveText("ממתין לאישור בעלים");
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);

    await signInAs(page, "li");
    await page.goto("/");
    await expect(bell(page)).toHaveAccessibleName(/^תקלות חדשות: [1-9]/);
    await expect(bell(page)).toHaveAttribute("href", "/tickets?status=new");
  });
});

test("a new alert shows on the open screen without a reload", async ({ page }) => {
  await signInAs(page, "tal");
  await page.goto("/vendors");
  await expect(bell(page)).toBeVisible();
  await expect(page.locator(".alert-toast")).toHaveCount(0);
  const description = `התראה ${randomUUID()}`;
  try {
    await db.from("tickets").insert({
      property_id: SEED_PROPERTIES.herzl.id, category: "אחר", description, status: "awaiting_owner", estimated_cost: 900, opened_by: "staff",
    });
    // Coming back to the app refreshes it, like the half-minute timer does.
    const toast = page.locator(".alert-toast");
    await expect(async () => {
      await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
      await expect(toast).toContainText("תקלה מחכה לאישור בעל הדירה", { timeout: 1500 });
    }).toPass({ timeout: 15_000 });
    await toast.getByRole("link", { name: "לרשימה" }).click();
    await expect(page).toHaveURL(/status=awaiting_owner$/);
  } finally {
    await db.from("tickets").delete().eq("description", description);
  }
});

test("a fault nobody touched for a week is marked in the list, on its page and on the dashboard", async ({ page, isMobile }) => {
  test.skip(isMobile, "the list and dashboard are Li's desktop screens");
  await signInAs(page, "li");
  await page.goto("/tickets"); // the electric fault: with a vendor, last touched 12 days ago
  const row = (text: string) => page.getByRole("table").getByRole("row").filter({ hasText: text });
  await expect(row("שקע בסלון לא עובד")).toContainText("לא טופלה שבוע");
  await expect(row("נזילה מתחת לכיור במטבח")).not.toContainText("לא טופלה שבוע");
  await page.goto(`/tickets/${SEED_TICKETS.bialikElectric.id}`);
  await expect(page.locator("main header")).toContainText("לא טופלה שבוע");
  await page.goto("/");
  await page.locator("#home-faults").getByRole("button").first().click();
  await expect(page.locator("#home-faults").getByRole("listitem").filter({ hasText: "שקע בסלון לא עובד" })).toContainText("לא טופלה שבוע");
});
