import { expect, test, type Locator, type Page } from "@playwright/test";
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

test("the dashboard shows the portfolio, the bialik lease ending and today's faults", async ({ page, isMobile }) => {
  test.setTimeout(90_000);
  await withLock(BIALIK_LEASE_LOCK, async () => {
    const { data: lease } = await serviceClient().from("leases").select("end_date").eq("id", SEED_LEASES.bialikActive.id).single();
    const daysLeft = daysBetween(todayInIsrael(), lease!.end_date as string); // 75 in the seed

    await page.goto("/");
    await expect(page.getByRole("heading", { name: "לוח בקרה", level: 1 })).toBeVisible();
    await expect(page.getByText(greetingFor(SEED_USERS.li.name))).toBeVisible();
    await expect(page.getByRole("img", { name: "פליטר, שיווק וניהול נכסים" }).first()).toBeVisible();
    await expect(page.getByRole("link", { name: "פתיחת תקלה" })).toHaveAttribute("href", "/tickets/new");

    // The KPI cards: counts that include the seed rows (other specs add rows in parallel, so "at least").
    const kpis = page.getByRole("navigation", { name: "מספרים על התיק" });
    const kpi = (label: string) => kpis.getByRole("link").filter({ hasText: label });
    const kpiNumber = async (label: string) => {
      await expect(kpi(label)).toHaveCount(1);
      return Number((await kpi(label).locator(".kpi-value").innerText()).replace(/[^\d.]/g, ""));
    };
    expect(await kpiNumber("תפוסה")).toBeGreaterThan(0); // dizengoff and bialik are rented
    await expect(kpi("תפוסה")).toContainText("דירות מושכרות");
    // This month's expected rent from the active leases (dizengoff 7,200 + bialik 5,800 in the seed, at least).
    expect(await kpiNumber("שכר דירה צפוי החודש")).toBeGreaterThanOrEqual(13000);
    expect(await kpiNumber("לקראת סיום חוזה")).toBeGreaterThanOrEqual(1); // bialik (under the lock)
    expect(await kpiNumber("תקלות פתוחות")).toBeGreaterThanOrEqual(3); // leak, electric, AC
    await expect(kpi("תפוסה")).toHaveAttribute("href", "/properties?status=occupied");
    await expect(kpi("לקראת סיום חוזה")).toHaveAttribute("href", "#home-ending");
    await expect(kpi("תקלות פתוחות")).toHaveAttribute("href", "/tickets");
    await expect(kpi("תקלות פתוחות")).toHaveClass(/kpi-alert/); // the seed leak is new

    // The portfolio: a donut with the occupancy, and the counts in words.
    const portfolio = section(page, "התיק שלך", false);
    await expect(portfolio.getByRole("img", { name: /תפוסה/ })).toBeVisible();
    await expect(portfolio.getByRole("listitem").filter({ hasText: "פנויות" })).toBeVisible();

    // Income by month: 12 bars (the last 6 on a phone), this month last.
    const chart = section(page, "הכנסה צפויה לפי חודש").getByRole("list");
    await expect(chart.getByRole("listitem")).toHaveCount(isMobile ? 6 : 12);
    await expect(chart.getByRole("listitem").last()).toHaveClass(/is-current/);

    // Needs attention now: bialik is 75 days from its end and nobody asked the tenant yet.
    const urgent = section(page, "דורש טיפול עכשיו");
    const urgentBialik = urgent.getByRole("listitem").filter({ hasText: SEED_PROPERTIES.bialik.address }).filter({ hasText: "חידוש חוזה" });
    await expect(urgentBialik).toContainText(`החוזה מסתיים בעוד ${daysLeft} ימים`);
    await expect(urgentBialik).toContainText("עוד לא פנו לשוכר");
    await expect(urgentBialik).not.toContainText("90 יום");
    await expect(urgentBialik.getByRole("link", { name: "לחידוש החוזה" })).toHaveAttribute(
      "href",
      `/properties/${SEED_PROPERTIES.bialik.id}#renewal`,
    );
    // The new leak is only 3 hours old: not yet "untouched for 24 hours".
    await expect(urgent.locator(`a[href="/tickets/${SEED_TICKETS.newLeak.id}"]`)).toHaveCount(0);

    // Leases ending: bialik's end90, linking to its card; dizengoff (355 days) is not there.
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

    // Desktop (glass ops look): the month's rent and its three counts beside the dot chart in the hero;
    // "לטפל היום" and "דורש טיפול עכשיו" side by side under it. Mobile: stacked, no horizontal scroll at 375px.
    const hero = await section(page, "הכנסה צפויה לפי חודש").boundingBox();
    const dots = await chart.boundingBox();
    const income = await kpi("שכר דירה צפוי החודש").boundingBox();
    const work = await section(page, "לטפל היום").boundingBox();
    const queue = await urgent.boundingBox();
    expect(work!.y).toBeGreaterThan(hero!.y + hero!.height - 1);
    if (isMobile) {
      expect(dots!.y).toBeGreaterThan(income!.y + income!.height - 1);
      expect(queue!.y).toBeGreaterThan(work!.y + work!.height - 1);
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
    } else {
      expect(dots!.x + dots!.width).toBeLessThan(income!.x + 1); // the chart sits to the left of the numbers (RTL)
      expect(Math.abs(work!.y - queue!.y)).toBeLessThan(2); // the work list and the queue side by side
    }

    // Each row opens its page.
    await leakRow.getByRole("link", { name: "לתקלה" }).click();
    await expect(page).toHaveURL(new RegExp(`/tickets/${SEED_TICKETS.newLeak.id}$`));
  });
});

test("the open-faults card opens the list of faults, with the seed leak in it", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("navigation", { name: "מספרים על התיק" }).getByRole("link").filter({ hasText: "תקלות פתוחות" }).click();
  await expect(page).toHaveURL(/\/tickets$/);
  await expect(page.locator(`a[href="/tickets/${SEED_TICKETS.newLeak.id}"]`).first()).toBeVisible();
});

test("the three number buttons stay put on hover and press", async ({ page, isMobile }) => {
  test.skip(isMobile, "hover is a desktop thing");
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  const buttons = page.getByRole("navigation", { name: "מספרים על התיק" }).locator(".kpi-stat");
  await expect(buttons).toHaveCount(3);
  // Every button and the words inside it, before, on hover, and while pressed.
  const boxes = () =>
    buttons.evaluateAll((els) =>
      els.flatMap((el) => [el, ...el.children].map((e) => { const r = e.getBoundingClientRect(); return [r.x, r.y, r.width, r.height]; })),
    );
  const before = await boxes();
  for (let i = 0; i < 3; i++) {
    await buttons.nth(i).hover();
    await page.waitForTimeout(250); // past the 0.15s transition
    expect(await boxes()).toEqual(before);
    await page.mouse.down();
    await page.waitForTimeout(250);
    expect(await boxes()).toEqual(before);
    await page.mouse.move(2, 2); // release elsewhere, so nothing opens
    await page.mouse.up();
  }
});

test("every status is the same gray glass pill, a red light marks what needs attention, and every action is lime", async ({ page }) => {
  await page.goto("/");
  const css = (l: Locator, pseudo?: string) =>
    l.evaluateAll((els, ps) => els.map((e) => { const c = getComputedStyle(e, ps); return [c.backgroundColor, c.color].join(" "); }), pseudo);
  const pills = page.locator("main .status");
  await expect(pills.first()).toBeVisible();
  expect(new Set(await css(pills)).size).toBe(1);

  const red = "rgb(240, 40, 45)";
  const vacant = page.locator("#home-vacant .status-vacant");
  expect(await vacant.count()).toBeGreaterThan(0);
  for (const pill of [vacant, page.locator("#home-urgent .status")])
    for (const light of await css(pill, "::before")) expect(light).toContain(red);
  for (const light of await css(page.locator("main .status-reminder"), "::before")) expect(light).not.toContain(red);

  const actions = await css(page.locator("main .dash-list .btn, main .queue-item .btn"));
  expect(actions.length).toBeGreaterThan(2);
  expect(new Set(actions)).toEqual(new Set(["rgb(200, 243, 110) rgb(29, 51, 0)"]));
});

test("the red light beside a count goes off when the count is zero", async ({ page, isMobile }) => {
  test.skip(isMobile, "the board is checked on desktop");
  const light = async (propertyId: string) => {
    await page.goto(`/tickets?view=board&property=${propertyId}`);
    const title = page.locator("#col-new");
    const color = await title.locator(".status").evaluate((e) => getComputedStyle(e, "::before").backgroundColor);
    return { count: await title.locator(".board-count").textContent(), color };
  };
  expect(await light(SEED_PROPERTIES.dizengoff.id)).toEqual({ count: "1", color: "rgb(240, 40, 45)" });
  expect(await light(SEED_PROPERTIES.herzl.id)).toEqual({ count: "0", color: "rgb(255, 255, 255)" });
});

test("the cards rise in, and show at once when the user asks for reduced motion", async ({ browser }, testInfo) => {
  test.skip(testInfo.project.name === "mobile", "checked once, on desktop");
  for (const reducedMotion of ["no-preference", "reduce"] as const) {
    const context = await browser.newContext({ baseURL: testInfo.project.use.baseURL, reducedMotion });
    const page = await context.newPage();
    try {
      await signInAs(page, "li");
      await page.goto("/");
      const card = page.getByRole("region", { name: "הכנסה צפויה לפי חודש" }); // the hero, first card to rise in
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
