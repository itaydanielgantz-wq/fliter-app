import { expect, test } from "@playwright/test";

test("/login is Hebrew, right-to-left, with the heading כניסה", async ({ page }) => {
  await page.goto("/login");
  await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
  await expect(page.locator("html")).toHaveAttribute("lang", "he");
  await expect(page.getByRole("heading", { name: "כניסה" })).toBeVisible();
});
