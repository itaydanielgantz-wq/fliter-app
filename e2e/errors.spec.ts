import { expect, test } from "@playwright/test";
import { signInAs } from "./helpers/auth";

// Hebrew error pages (app/not-found.tsx, app/error.tsx, app/global-error.tsx): never Next's English defaults.

test("an unknown address shows a Hebrew not-found page with a way back home", async ({ page }) => {
  await signInAs(page, "li");
  const res = await page.goto("/does-not-exist");
  expect(res?.status()).toBe(404);
  await expect(page.getByRole("heading", { level: 1, name: "הדף לא נמצא" })).toBeVisible();
  await expect(page.getByText("This page could not be found")).toHaveCount(0);
  const home = page.getByRole("link", { name: "חזרה לדף הבית" });
  await expect(home).toHaveAttribute("href", "/");
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(page.viewportSize()!.width);
});

test("an apartment that does not exist shows the same Hebrew page", async ({ page }) => {
  await signInAs(page, "li");
  await page.goto("/properties/00000000-0000-4000-8000-00000000ffff");
  await expect(page.getByRole("heading", { level: 1, name: "הדף לא נמצא" })).toBeVisible();
});

test("a contract file that doesn't exist answers with a Hebrew right-to-left page", async ({ page }) => {
  await signInAs(page, "li");
  const res = await page.request.get("/api/contract-file/00000000-0000-4000-8000-00000000ffff");
  expect(res.status()).toBe(404);
  expect(res.headers()["content-type"]).toMatch(/text\/html/);
  const html = await res.text();
  expect(html).toContain('dir="rtl"');
  expect(html).toContain("המסמך לא נמצא");
});
