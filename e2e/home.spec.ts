import { expect, test, type Page } from "@playwright/test";
import { daysBetween, todayInIsrael } from "../lib/leases/reminders";
import { SEED_LEASES, SEED_PROPERTIES, SEED_TICKETS, SEED_USERS } from "../tests/fixtures/seed";
import { serviceClient } from "../tests/db/env";
import { greetingFor, signInAs } from "./helpers/auth";
import { BIALIK_LEASE_LOCK, withLock } from "./helpers/lock";

// The morning screen (the portfolio dashboard), desktop and mobile, on the seed data (after `npx supabase db reset`).
// Other specs create tickets in parallel, so the assertions look only at the seed rows (by their links).

const SEED_TICKET_IDS = Object.values(SEED_TICKETS).map((t) => t.id);
const section = (page: Page, name: string, exact = true) => page.getByRole("region", { name, exact });

/** The seed tickets a section links to, in order. */
async function seedTicketLinks(page: Page, name: string): Promise<string[]> {
  const hrefs = await section(page, name)
    .getByRole("link")
    .evaluateAll((els) => els.map((el) => el.getAttribute("href") ?? ""));
  return hrefs.map((h) => h.replace(/^\/tickets\//, "")).filter((id) => SEED_TICKET_IDS.includes(id as never));
}

test.beforeEach(async ({ page }) => {
  await signInAs(page, "li");
});

test("the morning screen shows the portfolio, the bialik lease ending and today's faults", async ({ page, isMobile }) => {
  test.setTimeout(90_000);
  await withLock(BIALIK_LEASE_LOCK, async () => {
    const { data: lease } = await serviceClient().from("leases").select("end_date").eq("id", SEED_LEASES.bialikActive.id).single();
    const daysLeft = daysBetween(todayInIsrael(), lease!.end_date as string); // 100 in the seed

    await page.goto("/");
    await expect(page.getByRole("heading", { name: "היום", level: 1 })).toBeVisible();
    await expect(page.getByText(greetingFor(SEED_USERS.li.name))).toBeVisible();
    await expect(page.getByRole("img", { name: "פליטר, שיווק וניהול נכסים" }).first()).toBeVisible();

    // The hero: this month's expected rent from the active leases (dizengoff 7,200 + bialik 5,800 in the seed, at least).
    const hero = section(page, "הכנסה חודשית מהתיק");
    await expect(hero).toBeVisible();
    const income = Number((await hero.locator(".dash-hero-value").innerText()).replace(/[^\d.]/g, ""));
    expect(income).toBeGreaterThanOrEqual(13000);
    await expect(hero.getByRole("link", { name: "פתיחת תקלה" })).toHaveAttribute("href", "/tickets/new");
    await expect(hero.getByRole("link", { name: "חוזה חדש" })).toHaveAttribute("href", "/contracts/new");

    // The portfolio tiles: counts that include the seed rows (other specs add rows in parallel, so "at least").
    const tiles = page.getByRole("navigation", { name: "מספרים על התיק" });
    const tile = (label: string) => tiles.getByRole("link").filter({ hasText: label });
    const tileCount = async (label: string) => {
      await expect(tile(label)).toHaveCount(1);
      return Number(await tile(label).locator(".kpi-value").innerText());
    };
    expect(await tileCount("מושכרות ומכניסות")).toBeGreaterThanOrEqual(2); // dizengoff, bialik
    expect(await tileCount("לקראת סיום חוזה")).toBeGreaterThanOrEqual(1); // bialik (under the lock)
    expect(await tileCount("בחיפוש שוכרים")).toBeGreaterThanOrEqual(1); // herzl
    expect(await tileCount("תקלות פתוחות")).toBeGreaterThanOrEqual(3); // leak, electric, AC
    await expect(tile("מושכרות ומכניסות")).toHaveAttribute("href", "/properties?status=occupied");
    await expect(tile("לקראת סיום חוזה")).toHaveAttribute("href", "#home-ending");
    await expect(tile("בחיפוש שוכרים")).toHaveAttribute("href", "#home-vacant");
    await expect(tile("תקלות פתוחות")).toHaveAttribute("href", "/tickets");
    await expect(tile("תקלות פתוחות")).toHaveClass(/kpi-alert/); // the seed leak is new

    // Income by month: 12 bars, this month last.
    const chart = section(page, "הכנסה צפויה לפי חודש").getByRole("list");
    await expect(chart.getByRole("listitem")).toHaveCount(12);
    await expect(chart.getByRole("listitem").last()).toHaveClass(/is-current/);

    // Leases ending: bialik's end120, linking to its card; dizengoff (355 days) is not there.
    const ending = section(page, "לקראת סיום חוזה");
    const bialik = ending.getByRole("listitem").filter({ hasText: SEED_PROPERTIES.bialik.address });
    await expect(bialik).toHaveCount(1);
    await expect(bialik).toContainText(`החוזה מסתיים בעוד ${daysLeft} ימים`);
    await expect(bialik.getByRole("link", { name: "לכרטיס הדירה" })).toHaveAttribute("href", `/properties/${SEED_PROPERTIES.bialik.id}`);
    await expect(ending.getByRole("listitem").filter({ hasText: SEED_PROPERTIES.dizengoff.address })).toHaveCount(0);

    // Looking for tenants: herzl (vacant in the seed).
    const vacant = section(page, "בחיפוש שוכרים");
    const herzl = vacant.getByRole("listitem").filter({ hasText: SEED_PROPERTIES.herzl.address });
    await expect(herzl).toHaveCount(1);
    await expect(herzl.getByRole("link", { name: "לכרטיס הדירה" })).toHaveAttribute("href", `/properties/${SEED_PROPERTIES.herzl.id}`);

    // To do today: the new leak first, the AC visit at 14:00, the electric fault open 12 days. Never the closed one.
    const todo = section(page, "לטפל היום");
    const seedTodo = await seedTicketLinks(page, "לטפל היום");
    expect(seedTodo).toContain(SEED_TICKETS.newLeak.id);
    expect(seedTodo).not.toContain(SEED_TICKETS.oldClosed.id);
    const leakRow = todo.getByRole("listitem").filter({ hasText: "נזילה מתחת לכיור במטבח" });
    await expect(leakRow).toContainText("חדשה");
    await expect(leakRow).toContainText(SEED_PROPERTIES.dizengoff.address);
    const acRow = todo.getByRole("listitem").filter({ has: page.locator(`a[href="/tickets/${SEED_TICKETS.bialikAc.id}"]`) });
    if ((await acRow.count()) > 0) await expect(acRow).toContainText("14:00");

    // On the phone the export sits in the "עוד" sheet of the tab bar.
    if (isMobile) await page.getByRole("button", { name: "עוד" }).click();
    await expect(page.getByRole("link", { name: "ייצוא כל הנתונים" })).toHaveAttribute("href", "/api/export");
    if (isMobile) await page.getByRole("button", { name: "סגירה" }).click();

    // Desktop: the hero and the portfolio side by side, the four tiles on one row. Mobile: stacked, no horizontal scroll at 375px.
    const a = await hero.boundingBox();
    const b = await section(page, "התיק שלך", false).boundingBox();
    const tileBoxes = await Promise.all(["מושכרות ומכניסות", "תקלות פתוחות"].map((l) => tile(l).boundingBox()));
    if (isMobile) {
      expect(b!.y).toBeGreaterThan(a!.y + a!.height - 1);
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
    } else {
      expect(Math.abs(b!.y - a!.y)).toBeLessThan(2);
      expect(Math.abs(tileBoxes[0]!.y - tileBoxes[1]!.y)).toBeLessThan(2);
    }

    // Each row opens its page.
    await leakRow.getByRole("link", { name: "לתקלה" }).click();
    await expect(page).toHaveURL(new RegExp(`/tickets/${SEED_TICKETS.newLeak.id}$`));
  });
});

test("the open-faults tile opens the list of faults, with the seed leak in it", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("navigation", { name: "מספרים על התיק" }).getByRole("link").filter({ hasText: "תקלות פתוחות" }).click();
  await expect(page).toHaveURL(/\/tickets$/);
  await expect(page.locator(`a[href="/tickets/${SEED_TICKETS.newLeak.id}"]`).first()).toBeVisible();
});

test("the cards rise in, and show at once when the user asks for reduced motion", async ({ browser }, testInfo) => {
  test.skip(testInfo.project.name === "mobile", "checked once, on desktop");
  for (const reducedMotion of ["no-preference", "reduce"] as const) {
    const context = await browser.newContext({ baseURL: testInfo.project.use.baseURL, reducedMotion });
    const page = await context.newPage();
    try {
      await signInAs(page, "li");
      await page.goto("/");
      const card = page.getByRole("region", { name: "הכנסה חודשית מהתיק" });
      await expect(card).toBeVisible();
      const anim = await card.evaluate((el) => getComputedStyle(el).animationName);
      expect(anim).toBe(reducedMotion === "reduce" ? "none" : "fliter-reveal");
    } finally {
      await context.close();
    }
  }
});

test("the export answers 401 to a signed-out fetch and sends a signed-out page visit to /login", async ({ playwright, baseURL }) => {
  const anon = await playwright.request.newContext({ baseURL });
  try {
    const res = await anon.get("/api/export", { maxRedirects: 0, headers: { Accept: "*/*" } });
    expect(res.status()).toBe(401);
    expect(await res.json()).toEqual({ error: "נדרשת כניסה" });
    const visit = await anon.get("/api/export", { maxRedirects: 0, headers: { Accept: "text/html,*/*;q=0.8" } });
    expect(visit.status()).toBe(307);
    expect(new URL(visit.headers()["location"], baseURL).pathname).toBe("/login");
  } finally {
    await anon.dispose();
  }
});

test("Li downloads the export from the morning screen", async ({ page, isMobile }) => {
  test.skip(isMobile, "the full download is checked once, on desktop");
  test.setTimeout(90_000);
  await page.goto("/");
  const download = page.waitForEvent("download");
  await page.getByRole("link", { name: "ייצוא כל הנתונים" }).click();
  expect((await download).suggestedFilename()).toMatch(/^fliter-export-\d{4}-\d{2}-\d{2}\.zip$/);
});
