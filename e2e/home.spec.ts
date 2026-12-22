import { randomUUID } from "node:crypto";
import { expect, test, type Locator, type Page } from "@playwright/test";
import { addDays, daysBetween, todayInIsrael } from "../lib/leases/reminders";
import { SEED_LEASES, SEED_PROPERTIES, SEED_TICKETS, SEED_USERS } from "../tests/fixtures/seed";
import { serviceClient } from "../tests/db/env";
import { greetingFor, signInAs } from "./helpers/auth";
import { BIALIK_LEASE_LOCK, withLock } from "./helpers/lock";

// The morning screen (the portfolio dashboard), desktop and mobile, on the seed data (after `npx supabase db reset`).
// Other specs create tickets in parallel, so the assertions look only at the seed rows (by their links).

const section = (page: Page, name: string, exact = true) => page.getByRole("region", { name, exact });

/** A tile: its button, and the list it opens. */
const tile = (page: Page, name: string) => {
  const root = section(page, name);
  return { root, button: root.getByRole("button", { name: new RegExp(`^${name}`) }), list: root.getByRole("group", { name }) };
};
const tileNumber = async (page: Page, name: string) => Number((await tile(page, name).root.locator(".pop-tile-count").innerText()).trim());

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
    await expect(kpi("תפוסה")).toHaveAttribute("href", "/properties?status=occupied");
    // The lease-end and fault counts moved to the tiles.
    await expect(kpis.getByRole("link")).toHaveCount(2);
    expect(await tileNumber(page, "תקלות")).toBeGreaterThanOrEqual(3); // leak, electric, AC
    expect(await tileNumber(page, "דירות לפני סיום חוזה")).toBeGreaterThanOrEqual(1); // bialik (under the lock)
    expect(await tileNumber(page, "דירות פנויות")).toBeGreaterThanOrEqual(1); // herzl
    for (const name of ["תקלות", "דירות לפני סיום חוזה", "דירות פנויות"]) await expect(tile(page, name).list).toBeHidden();
    await expect(section(page, "דורש טיפול עכשיו")).toHaveCount(0);

    // The portfolio: a donut with the occupancy, and the counts in words.
    const portfolio = section(page, "התיק שלך", false);
    await expect(portfolio.getByRole("img", { name: /תפוסה/ })).toBeVisible();
    await expect(portfolio.getByRole("listitem").filter({ hasText: "פנויות" })).toBeVisible();

    // Income by month: 12 bars (the last 6 on a phone), this month last.
    const chart = section(page, "הכנסה צפויה לפי חודש").getByRole("list");
    // Six months on a phone and in the narrow card of a small laptop, the whole year on a wider screen.
    await expect(chart.getByRole("listitem")).toHaveCount(6);
    if (!isMobile) {
      const small = page.viewportSize()!;
      await page.setViewportSize({ width: 1600, height: 900 });
      await expect(chart.getByRole("listitem")).toHaveCount(12);
      await page.setViewportSize(small);
    }
    await expect(chart.getByRole("listitem").last()).toHaveClass(/is-current/);

    // Leases ending: bialik, nobody asked the tenant yet; dizengoff (355 days) is not there.
    const ending = tile(page, "דירות לפני סיום חוזה");
    await ending.button.click();
    const bialik = ending.list.getByRole("listitem").filter({ hasText: SEED_PROPERTIES.bialik.address });
    await expect(bialik).toHaveCount(1);
    await expect(bialik).toContainText(`החוזה מסתיים בעוד ${daysLeft} ימים`);
    await expect(bialik).toContainText("עוד לא פנו לשוכר");
    await expect(bialik.getByRole("link", { name: "לכרטיס הדירה" })).toHaveAttribute("href", `/properties/${SEED_PROPERTIES.bialik.id}#renewal`);
    await expect(ending.list.getByRole("listitem").filter({ hasText: SEED_PROPERTIES.dizengoff.address })).toHaveCount(0);
    await ending.list.getByRole("button", { name: "סגירה" }).click();
    await expect(ending.list).toBeHidden();

    // Looking for tenants: herzl (vacant in the seed).
    const vacant = tile(page, "דירות פנויות");
    await vacant.button.click();
    const herzl = vacant.list.getByRole("listitem").filter({ hasText: SEED_PROPERTIES.herzl.address });
    await expect(herzl).toHaveCount(1);
    await expect(herzl.getByRole("link", { name: "לכרטיס הדירה" })).toHaveAttribute("href", `/properties/${SEED_PROPERTIES.herzl.id}`);
    await page.keyboard.press("Escape");
    await expect(vacant.list).toBeHidden();
    await expect(vacant.button).toBeFocused();

    // On the phone the export sits in the "עוד" sheet of the tab bar.
    if (isMobile) await page.getByRole("button", { name: "עוד" }).click();
    await expect(page.getByRole("link", { name: "ייצוא כל הנתונים" })).toHaveAttribute("href", "/api/export");
    if (isMobile) await page.getByRole("button", { name: "סגירה" }).click();

    // Under the hero: the tiles; "לטפל היום" beside them. Side by side on a desktop, stacked on a phone without a sideways scroll.
    const hero = await section(page, "הכנסה צפויה לפי חודש").boundingBox();
    const dots = await chart.boundingBox();
    const income = await kpi("שכר דירה צפוי החודש").boundingBox();
    const first = await tile(page, "תקלות").root.boundingBox();
    const last = await tile(page, "דירות פנויות").root.boundingBox();
    const work = await section(page, "לטפל היום").boundingBox();
    expect(first!.y).toBeGreaterThan(hero!.y + hero!.height - 1);
    if (isMobile) {
      expect(work!.y).toBeGreaterThan(last!.y + last!.height - 1);
      expect(dots!.y).toBeGreaterThan(income!.y + income!.height - 1);
      expect(last!.y).toBeGreaterThan(first!.y + first!.height - 1);
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
    } else {
      // The diary stands beside the income card, on the same line.
      expect(Math.abs(work!.y - hero!.y)).toBeLessThanOrEqual(1);
      expect(work!.x + work!.width).toBeLessThanOrEqual(hero!.x);
      expect(dots!.x + dots!.width).toBeLessThan(income!.x + 1); // the chart sits to the left of the numbers (RTL)
      expect(Math.abs(first!.y - last!.y)).toBeLessThan(2);
    }

    // A fault opens from its tile.
    const faults = tile(page, "תקלות");
    await faults.button.click();
    await expect(faults.list.locator(`a[href="/tickets/${SEED_TICKETS.oldClosed.id}"]`)).toHaveCount(0);
    await expect(faults.list.getByRole("link", { name: "לכל התקלות" })).toHaveAttribute("href", "/tickets");
    const leak = faults.list.getByRole("listitem").filter({ hasText: "נזילה מתחת לכיור במטבח" });
    await expect(leak).toContainText(SEED_PROPERTIES.dizengoff.address);
    await leak.getByRole("link", { name: "לתקלה" }).click();
    await expect(page).toHaveURL(new RegExp(`/tickets/${SEED_TICKETS.newLeak.id}$`));
  });
});

test("resting the mouse on a tile opens its list, leaving closes it, a click keeps it; the tiles never move", async ({ page, isMobile }) => {
  test.skip(isMobile, "hover is a desktop thing; the phone taps in the test above");
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  const names = ["תקלות", "דירות לפני סיום חוזה", "דירות פנויות"];
  const boxes = () =>
    page.locator(".pop-tile-button, #home-todo").evaluateAll((els) =>
      els.flatMap((el) => [el, ...el.children].map((e) => { const r = e.getBoundingClientRect(); return [r.x, r.y, r.width, r.height]; })),
    );
  const before = await boxes();
  for (const name of names) {
    const { button, list } = tile(page, name);
    await button.hover();
    await expect(list).toBeVisible();
    expect(await boxes()).toEqual(before);
    const b = await list.boundingBox();
    expect(b!.x).toBeGreaterThanOrEqual(0);
    await page.mouse.move(b!.x + b!.width / 2, b!.y + 20, { steps: 5 }); // into the list: it stays open
    await page.waitForTimeout(400);
    await expect(list).toBeVisible();
    await page.mouse.move(2, 2);
    await expect(list).toBeHidden();
  }
  const { button, list } = tile(page, names[2]);
  await button.click();
  await page.mouse.move(2, 2);
  await page.waitForTimeout(400);
  await expect(list).toBeVisible();
  await page.getByRole("heading", { level: 1 }).click();
  await expect(list).toBeHidden();
});

test("the first screen fits whole on common computer screens", async ({ page, isMobile }) => {
  test.skip(isMobile, "the phone scrolls");
  for (const [width, height] of [
    [1280, 585],
    [1366, 633],
    [1440, 789],
    [1536, 730],
    [1891, 907],
    [2560, 1300],
  ]) {
    await page.setViewportSize({ width, height });
    await page.goto("/");
    await page.waitForLoadState("networkidle"); // the edits below must come after React has taken over
    // The income of the real portfolio has six digits; the seed's has five.
    await page.locator(".kpi-hero .kpi-value .ltr").evaluate((el) => (el.textContent = "235,610 ₪"));
    await page.locator(".dot-tag").evaluate((el) => (el.textContent = "235,610 ₪"));
    const seen = await page.evaluate(() => {
      const box = (selector: string) => document.querySelector(selector)!.getBoundingClientRect();
      const cut = (selector: string) => {
        const el = document.querySelector(selector)!;
        return el.scrollHeight - el.clientHeight;
      };
      const [number, tag] = [box(".kpi-hero .kpi-value"), box(".dot-tag")];
      return {
        bottom: Math.max(box(".dash-tiles").bottom, box("#home-todo").bottom),
        cut: Math.max(cut(".hero"), cut(".hero-body"), document.documentElement.scrollWidth - window.innerWidth),
        apart: number.left >= tag.right || number.right <= tag.left,
        edges: Math.round(Math.abs(box(".topbar-greeting").right - box(".hero").right)),
      };
    });
    const size = `${width}x${height}`;
    expect(seen.bottom, `${size}: the cards end inside the screen`).toBeLessThanOrEqual(height);
    expect(seen.cut, `${size}: nothing is cut`).toBeLessThanOrEqual(1);
    expect(seen.apart, `${size}: the chart's tag is clear of the number`).toBe(true);
    expect(seen.edges, `${size}: the top bar lines up with the cards`).toBeLessThanOrEqual(1);
  }
});

test("the diary: a task, a meeting and a conference, each in its place until it is done; the other one sees them", async ({ page, browser, isMobile }, testInfo) => {
  const run = randomUUID().slice(0, 8);
  const today = todayInIsrael();
  const db = serviceClient();
  try {
    await page.goto("/");
    const todo = section(page, "לטפל היום");
    const form = todo.getByRole("form", { name: "רישום ביומן" });
    const row = (text: string) => todo.getByRole("listitem").filter({ hasText: `${text} ${run}` });
    const write = async (text: string, more: { kind?: string; date?: string; time?: string; who?: string } = {}) => {
      await form.getByLabel("מה לרשום?").fill(`${text} ${run}`);
      if (more.kind) await form.getByLabel("סוג").selectOption({ label: more.kind });
      if (more.date) await form.getByLabel(/^תאריך/).fill(more.date);
      if (more.time) await form.getByLabel(/^שעה/).fill(more.time);
      if (more.who) await form.getByLabel("למי").selectOption({ label: more.who });
      await form.getByRole("button", { name: "הוספה" }).click();
    };

    await form.getByRole("button", { name: "הוספה" }).click();
    await expect(form.getByRole("alert")).toHaveText("כתבו מה לרשום.");
    await write("משימה פתוחה");
    await expect(row("משימה פתוחה")).toContainText("בלי תאריך");
    await expect(row("משימה פתוחה")).toContainText("משימה · לי וטל");
    await expect(form.getByLabel("מה לרשום?")).toHaveValue("");

    // A meeting needs a date; what was typed stays.
    await write("פגישה", { kind: "פגישה", who: "טל" });
    await expect(form.getByRole("alert")).toHaveText("לפגישה ולכנס צריך תאריך.");
    await expect(form.getByLabel("מה לרשום?")).toHaveValue(`פגישה ${run}`);
    await write("פגישה", { date: today, time: "23:45" });
    await expect(row("פגישה")).toContainText("היום בשעה 23:45");
    await expect(row("פגישה")).toContainText("פגישה · טל");
    const next = addDays(today, 7);
    await write("כנס", { kind: "כנס", date: next });
    await expect(row("כנס")).toContainText(next.split("-").reverse().join("/"));

    // A task whose day has passed is under "דחוף ולא טופל", with a red light.
    await db.from("reminders").insert({ text: `משימה ישנה ${run}`, due_date: addDays(today, -1) });
    await page.reload();
    const late = todo.locator(".diary-group").filter({ has: page.getByRole("heading", { name: "דחוף ולא טופל" }) });
    await expect(late.getByRole("listitem").filter({ hasText: `משימה ישנה ${run}` }).locator(".status")).toContainText("היה ל-");
    if (isMobile) expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);

    const other = await browser.newContext({ baseURL: testInfo.project.use.baseURL });
    try {
      const tal = await other.newPage();
      await signInAs(tal, "tal");
      await tal.goto("/");
      await expect(section(tal, "לטפל היום").getByRole("listitem").filter({ hasText: run })).toHaveCount(4);
    } finally {
      await other.close();
    }

    await row("פגישה").getByRole("button", { name: "בוצע" }).click();
    await expect(row("פגישה")).toHaveCount(0);
    await expect(row("כנס")).toHaveCount(1);
  } finally {
    await db.from("reminders").delete().like("text", `%${run}`);
  }
});

test("an urgent fault is under דחוף ולא טופל", async ({ page }) => {
  const db = serviceClient();
  const { data, error } = await db
    .from("tickets")
    .insert({ property_id: SEED_PROPERTIES.herzl.id, category: "חשמל", description: `דחופה ${randomUUID().slice(0, 8)}`, status: "new", urgency: "urgent", opened_by: "staff" })
    .select("id")
    .single();
  expect(error).toBeNull();
  try {
    await page.goto("/");
    const fault = section(page, "לטפל היום").getByRole("listitem").filter({ has: page.locator(`a[href="/tickets/${data!.id}"]`) });
    await expect(fault).toContainText("תקלה דחופה");
  } finally {
    await db.from("tickets").delete().eq("id", data!.id);
  }
});

test("לקידום opens the company's posts, and העתקה copies one", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.goto("/");
  await page.getByRole("link", { name: "לקידום" }).click();
  await expect(page).toHaveURL(/\/promotion$/);
  await expect(page.getByRole("heading", { name: "קידום העסק", level: 1 })).toBeVisible();
  await expect(page.getByRole("article")).toHaveCount(8);
  await expect(page.getByText("טיוטה", { exact: true })).toHaveCount(8);
  const post = page.getByRole("article", { name: "לינקדין: התיקון החמישי" });
  await post.getByRole("button", { name: /העתקה/ }).click();
  await expect(post.getByRole("status")).toHaveText("הטקסט הועתק.");
  const copied = await page.evaluate(() => navigator.clipboard.readText());
  expect(copied.startsWith("מתי מפסיקים לתקן ומתחילים להחליף?")).toBe(true);
  expect(copied).not.toContain("תמונה:");
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
});

test("every status is the same gray glass pill, a red light marks what needs attention, and every action is lime", async ({ page }) => {
  await page.goto("/");
  const css = (l: Locator, pseudo?: string) =>
    l.evaluateAll((els, ps) => els.map((e) => { const c = getComputedStyle(e, ps); return [c.backgroundColor, c.color].join(" "); }), pseudo);
  const pills = page.locator("main .status");
  await expect(pills.first()).toBeAttached(); // most are in the closed lists of the tiles
  expect(new Set(await css(pills)).size).toBe(1);

  const red = "rgb(240, 40, 45)";
  const vacant = page.locator("#home-vacant .status-vacant");
  expect(await vacant.count()).toBeGreaterThan(0);
  for (const light of await css(vacant, "::before")) expect(light).toContain(red);
  for (const light of await css(page.locator("main .status-reminder"), "::before")) expect(light).not.toContain(red);

  const actions = await css(page.locator("main .dash-list .btn"));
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
