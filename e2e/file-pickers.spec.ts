import { expect, test } from "@playwright/test";
import { SEED_PROPERTIES } from "../tests/fixtures/seed";
import { signInAs } from "./helpers/auth";

// The browser's own file input shows English ("Choose Files", "No file chosen"). Every picker hides it and shows
// a Hebrew label-button instead (DESIGN.md), and none forces the camera with `capture`,
// except "צילום עמוד" on "חוזה שכירות חדש": Itay asked that it open the camera at once (2.1.2027).

const PAGES = ["/tickets/new", "/contracts/new", `/properties/${SEED_PROPERTIES.dizengoff.id}`];

test.beforeEach(async ({ page }) => {
  await signInAs(page, "tal");
});

for (const url of PAGES) {
  test(`no native file input shows on ${url}`, async ({ page }) => {
    await page.goto(url);
    const inputs = page.locator('input[type="file"]');
    await expect(inputs.first()).toBeAttached();
    for (const input of await inputs.all()) {
      await expect(input).toHaveClass(/visually-hidden/);
      const id = await input.getAttribute("id");
      expect(id).toBeTruthy();
      const button = page.locator(`label.file-pick[for="${id}"]`);
      await expect(button).toBeVisible();
      if (url === "/contracts/new" && (await button.innerText()).includes("צילום עמוד")) await expect(input).toHaveAttribute("capture", "environment");
      else await expect(input).not.toHaveAttribute("capture");
      await expect(button).toHaveText(/[\u0590-\u05FF]/);
    }
  });
}
