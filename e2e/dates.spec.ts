import { expect, test, type Page } from "@playwright/test";
import { SEED_LEASES } from "../tests/fixtures/seed";
import { serviceClient } from "../tests/db/env";
import { signInAs } from "./helpers/auth";

// Every day on every screen is dd/mm/yyyy (Itay, 2.1.2027), also in a browser whose language is English.
test.use({ locale: "en-US" });

const OTHER_DATE = /\b\d{4}-\d{2}-\d{2}\b|\b\d{1,2}\.\d{1,2}\.\d{2,4}\b|\b\d{1,2}\/\d{1,2}\/\d{2}\b|\b(\d\/\d{1,2}|\d{1,2}\/\d)\/\d{4}\b/;

async function check(page: Page, path: string) {
  await page.goto(path);
  await expect(page.getByRole("heading", { level: 1 }).first()).toBeVisible();
  const text = await page.locator("body").innerText();
  expect.soft(OTHER_DATE.exec(text)?.[0], `a date on ${path}`).toBeUndefined();
  expect.soft(/\b[AP]M\b/i.exec(text)?.[0], `AM or PM on ${path}`).toBeUndefined();
  expect.soft(await page.locator('input[type="date"]:not([aria-hidden]), input[type="datetime-local"], input[type="time"]').count(), `a native date or hour field on ${path}`).toBe(0);
}

test("every staff screen shows dd/mm/yyyy", async ({ page }) => {
  test.setTimeout(150_000);
  const db = serviceClient();
  const { data: tickets } = await db.from("tickets").select("id, closed_at").order("created_at").limit(4);
  const { data: lease } = await db.from("leases").select("property_id").eq("status", "active").limit(1).single();
  await signInAs(page, "li");
  for (const path of [
    "/",
    "/properties",
    `/properties/${lease!.property_id}`,
    `/properties/${lease!.property_id}/edit`,
    `/properties/${lease!.property_id}/end`,
    "/properties/archive",
    "/tickets",
    ...tickets!.map((t) => `/tickets/${t.id}`),
    "/contracts/queue",
    "/publishing",
    "/promotion",
  ])
    await check(page, path);
});

test("the tenant's screen shows dd/mm/yyyy", async ({ page }) => {
  const token = Object.values(SEED_LEASES)[0].token;
  await page.goto(`/t/${token}`);
  await expect(page.locator("h1")).toBeVisible();
  expect(OTHER_DATE.exec(await page.locator("body").innerText())?.[0]).toBeUndefined();
});
