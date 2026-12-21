import { expect, test } from "@playwright/test";
import { signInAs } from "./helpers/auth";

// "מצב לילה": in the side menu on desktop, in the "עוד" sheet on the phone. Remembered for the next page.
test("night mode turns on, survives the next page, and turns off again", async ({ page, isMobile }) => {
  await signInAs(page, "li");
  await page.goto("/");
  const html = page.locator("html");
  const openMenu = async () => {
    if (isMobile) await page.getByRole("button", { name: "עוד", exact: true }).click();
  };
  await expect(html).toHaveAttribute("data-theme", "light");

  await openMenu();
  await page.getByRole("button", { name: "מצב לילה" }).click();
  await expect(html).toHaveAttribute("data-theme", "dark");

  await page.goto("/tickets");
  await expect(html).toHaveAttribute("data-theme", "dark");
  const [bg, text] = await page.evaluate(() => {
    const s = getComputedStyle(document.body);
    return [s.backgroundColor, s.color];
  });
  expect(bg).toBe("rgb(32, 34, 37)");
  expect(text).toBe("rgb(228, 229, 232)");

  // Hints inside fields stay readable: the light muted gray, not the browser's default.
  const hint = await page.getByRole("searchbox").first().evaluate((el) => getComputedStyle(el, "::placeholder").color);
  expect(hint).toBe("rgb(184, 188, 195)");

  await openMenu();
  await page.getByRole("button", { name: "מצב יום" }).click();
  await expect(html).toHaveAttribute("data-theme", "light");
});
