import { expect, test, type Locator, type Page } from "@playwright/test";
import { signInAs } from "./helpers/auth";

// The rest of the suite runs without WebGL (playwright.config.ts): drawing in software is slow, and the CSS look is
// what a browser without WebGL shows. Here it is on.
test.use({ launchOptions: { args: [] } });
test.beforeEach(() => test.setTimeout(90_000)); // drawn by the processor here, frame by frame
const SLOW = { timeout: 20_000 };

// The milky glass (Itay, 28.12.2026): components/Glass.tsx draws it on the menu, the cards and the buttons, and only
// the buttons move.
const drawn = (host: Locator) => expect(host).toHaveAttribute("data-glass-ready", "", SLOW);
const box = async (l: Locator) => (await l.boundingBox())!;
/** There is no graphics card here: say there is one, or <Glass> leaves the CSS look on. */
const withGraphicsCard = (page: Page) =>
  page.addInitScript(() => {
    const UNMASKED_RENDERER_WEBGL = 0x9246;
    const real = WebGL2RenderingContext.prototype.getParameter;
    WebGL2RenderingContext.prototype.getParameter = function (name: number) {
      return name === UNMASKED_RENDERER_WEBGL ? "A graphics card" : real.call(this, name);
    };
  });
const newButton = (page: Page) => page.locator(".topbar-new");

test("the cards and the buttons are drawn as glass, and the page does not grow sideways", async ({ page, isMobile }) => {
  await withGraphicsCard(page);
  await signInAs(page, "li");
  await page.goto("/");
  await drawn(page.locator("#home-chart"));
  await drawn(page.locator("#home-faults .pop-tile-button"));
  await drawn(isMobile ? page.locator(".tabbar") : page.locator(".app-menu"));
  await drawn(page.locator(".topbar-search .btn-secondary"));
  if (!isMobile) await drawn(page.locator(".app-shell"));
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
});

test("the sign-in page does not grow sideways either", async ({ page }) => {
  await withGraphicsCard(page);
  await page.goto("/login");
  await drawn(page.locator(".auth-card"));
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
  const card = await box(page.locator(".auth-card"));
  const room = await page.evaluate(() => document.documentElement.clientWidth);
  expect(Math.abs(card.x - (room - card.x - card.width))).toBeLessThanOrEqual(1);
});

test("a pressed button gives and comes back; a card stays still", async ({ page, isMobile }) => {
  test.skip(isMobile, "no pointer to rest on a phone");
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await withGraphicsCard(page);
  await signInAs(page, "li");
  await page.goto("/");
  const button = newButton(page);
  await drawn(button);
  const card = page.locator("#home-chart");
  await page.waitForTimeout(1200); // the entry animation
  const [rest, still] = [await box(button), await box(card)];
  await button.hover();
  await page.mouse.down();
  await expect.poll(async () => (await box(button)).width, SLOW).toBeGreaterThan(rest.width + 0.5);
  await page.mouse.up();
  await page.keyboard.press("Escape"); // the menu it opened
  await card.hover();
  await expect.poll(async () => Math.abs((await box(button)).width - rest.width), SLOW).toBeLessThan(0.1);
  expect(await box(card)).toEqual(still);
});

test("with less motion asked for, a button keeps its size", async ({ page, isMobile }) => {
  test.skip(isMobile, "no pointer to rest on a phone");
  await withGraphicsCard(page);
  await signInAs(page, "li");
  await page.goto("/");
  const button = newButton(page);
  await drawn(button);
  const rest = await box(button);
  await button.hover();
  await page.mouse.down();
  await page.waitForTimeout(500);
  expect(await box(button)).toEqual(rest);
});

test("a computer without a graphics card keeps the light CSS look", async ({ page }) => {
  await signInAs(page, "li");
  await page.goto("/");
  await page.waitForLoadState("networkidle");
  await page.waitForTimeout(5000); // where it is drawn, it is drawn by now
  await expect(page.locator("canvas")).toHaveCount(0);
  await expect(page.locator("[data-glass-host]")).toHaveCount(0);
});
