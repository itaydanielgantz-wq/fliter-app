import { expect, test, type Page } from "@playwright/test";
import { SEED_PROPERTIES } from "../tests/fixtures/seed";
import { apartmentChoices, expectApartment } from "./helpers/apartment";
import { signInAs } from "./helpers/auth";

// The last five searches, offered in every search field when the cursor is in it: the top bar's box, and the fields that
// choose an apartment. One list per user, kept after signing out, started over at midnight (Itay, 2.1.2027).

const box = (page: Page) => page.getByRole("searchbox", { name: "חיפוש דירה, דייר או ספק" });
const list = (page: Page) => page.getByRole("list", { name: "חיפושים אחרונים" });
const rows = (page: Page) => list(page).getByRole("link");

async function search(page: Page, text: string) {
  await box(page).fill(text);
  await box(page).press("Enter");
  await expect(page.getByText(`עבור "${text}"`)).toBeVisible();
  // The results are on screen before the page's script runs, and it is the script that keeps the search.
  await expect.poll(() => page.evaluate(() => JSON.stringify({ ...localStorage }))).toContain(text);
}

test("the cursor in the search box lists the last five searches, and a click opens one again", async ({ page }) => {
  await signInAs(page, "li");
  await page.goto("/");
  await box(page).click();
  await expect(list(page)).toHaveCount(0); // nothing searched yet: no empty box

  for (const q of ["הרצל", "יוסי", "רוני", "דיזנגוף", "מוטי", "ביאליק"]) await search(page, q);
  await page.goto("/");
  await expect(list(page)).toHaveCount(0);
  await box(page).click();
  await expect(rows(page)).toHaveText(["ביאליק", "מוטי", "דיזנגוף", "רוני", "יוסי"]);

  // Over the cards, inside the screen, and a tap lands on the row and not on what is behind it.
  const last = (await rows(page).last().boundingBox())!;
  expect(last.x).toBeGreaterThanOrEqual(0);
  expect(last.x + last.width).toBeLessThanOrEqual(page.viewportSize()!.width);
  expect(last.height).toBeGreaterThanOrEqual(44);

  await rows(page).filter({ hasText: "רוני" }).click();
  await expect(page).toHaveURL(/\/search\?q=/);
  await expect(page.getByText('עבור "רוני"')).toBeVisible();
  await expect(box(page)).toHaveValue("רוני");
  await expect(list(page)).toHaveCount(0);

  // From one results page to another: the box follows, and the list is in the new order.
  await box(page).click();
  await expect(rows(page)).toHaveText(["רוני", "ביאליק", "מוטי", "דיזנגוף", "יוסי"]);
  await rows(page).nth(1).click();
  await expect(page.getByText('עבור "ביאליק"')).toBeVisible();
  await expect(box(page)).toHaveValue("ביאליק");
});

test("typing, Escape and a click elsewhere close the list, and the arrows walk it", async ({ page }) => {
  await signInAs(page, "li");
  await page.goto("/");
  await search(page, "הרצל");
  await search(page, "יוסי");
  await page.goto("/");

  await box(page).click();
  await expect(rows(page)).toHaveCount(2);
  await box(page).pressSequentially("א");
  await expect(list(page)).toHaveCount(0);
  await box(page).fill("");
  await expect(rows(page)).toHaveCount(2);

  await page.keyboard.press("Escape");
  await expect(list(page)).toHaveCount(0);
  await box(page).press("ArrowDown");
  await page.keyboard.press("ArrowDown");
  await expect(rows(page).first()).toBeFocused();
  await page.keyboard.press("ArrowDown");
  await expect(rows(page).last()).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(list(page)).toHaveCount(0);
  await expect(box(page)).toBeFocused();

  await box(page).click();
  await expect(rows(page)).toHaveCount(2);
  await page.mouse.click(5, page.viewportSize()!.height / 2);
  await expect(list(page)).toHaveCount(0);
});

test("each user has their own list; it stays after signing out and starts over at midnight", async ({ page }) => {
  await page.clock.install({ time: new Date("2027-01-02T21:30:00Z") }); // 23:30 in Israel
  await page.clock.resume();
  await signInAs(page, "li");
  await page.goto("/");
  await search(page, "הרצל");
  // Signed out. Not with the button: it ends every session of Li, also those of the tests running beside this one.
  await page.context().clearCookies();
  await page.goto("/");
  await expect(page).toHaveURL(/\/login/);

  await signInAs(page, "tal");
  await page.goto("/");
  await box(page).click();
  await expect(box(page)).toBeFocused();
  await expect(list(page)).toHaveCount(0);

  await page.context().clearCookies();
  await signInAs(page, "li");
  await page.goto("/");
  await box(page).click();
  await expect(rows(page)).toHaveText(["הרצל"]);
  await page.keyboard.press("Escape");

  await page.clock.setSystemTime(new Date("2027-01-02T22:01:00Z")); // 00:01, the next day
  await box(page).click();
  await expect(box(page)).toBeFocused();
  await expect(list(page)).toHaveCount(0);
});

test("a field that chooses an apartment offers the searches that fit one, and adds its own", async ({ page }) => {
  await signInAs(page, "li");
  await page.goto("/");
  await search(page, "דיזנגוף");
  await search(page, "יוסי"); // a vendor: of no use where an apartment is chosen
  await page.goto("/tickets/new");
  const picker = page.getByLabel("דירה", { exact: true });
  const offered = page.locator(".picker-recent");
  await expect(async () => {
    await picker.click();
    await expect(offered).toHaveText(["דיזנגוף"], { timeout: 1_000 });
  }).toPass();

  await offered.click();
  await expect(picker).toHaveValue("דיזנגוף");
  await expect(offered).toHaveCount(0);
  await expect(apartmentChoices(picker)).toHaveCount(1);
  await picker.press("Enter");
  await expectApartment(picker, SEED_PROPERTIES.dizengoff.id);

  await picker.fill("ביאליק");
  await picker.press("Enter");
  await expectApartment(picker, SEED_PROPERTIES.bialik.id);
  await picker.click();
  await expect(offered).toHaveText(["ביאליק", "דיזנגוף"]);
  await picker.press("Escape");
  await expectApartment(picker, SEED_PROPERTIES.bialik.id);

  await page.goto("/");
  await box(page).click();
  await expect(rows(page)).toHaveText(["ביאליק", "דיזנגוף", "יוסי"]);
});
