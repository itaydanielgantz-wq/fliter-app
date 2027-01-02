import { randomUUID } from "node:crypto";
import { expect, test, type Locator, type Page } from "@playwright/test";
import { addDays, daysBetween, todayInIsrael } from "../lib/leases/reminders";
import { SEED_LEASES, SEED_PROPERTIES, SEED_TICKETS, SEED_USERS } from "../tests/fixtures/seed";
import { serviceClient } from "../tests/db/env";
import { greetingFor, signInAs } from "./helpers/auth";
import { BIALIK_LEASE_LOCK, ROW_COUNTS_LOCK, withLock } from "./helpers/lock";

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
    // No shortcut buttons on the dashboard: a new fault or lease starts from the menu, "+ חדש" or its own screen.
    const main = page.getByRole("main");
    for (const name of ["פתיחת תקלה", "חוזה שכירות חדש", "ייצוא כל הנתונים"]) {
      await expect(main.getByRole("link", { name })).toHaveCount(0);
    }

    // The KPI cards: counts that include the seed rows (other specs add rows in parallel, so "at least").
    const kpi = (label: string) => page.getByRole("button", { name: new RegExp(`^${label}`) });
    const kpiNumber = async (label: string) => {
      await expect(kpi(label)).toHaveCount(1);
      return Number((await kpi(label).locator(".kpi-value").innerText()).replace(/[^\d.]/g, ""));
    };
    // This month's expected rent from the active leases (dizengoff 7,200 + bialik 5,800 in the seed, at least).
    expect(await kpiNumber("שכר דירה צפוי החודש")).toBeGreaterThanOrEqual(13000);
    // The occupancy is in the dial, the lease-end and fault counts in the tiles.
    expect(await tileNumber(page, "תקלות")).toBeGreaterThanOrEqual(3); // leak, electric, AC
    expect(await tileNumber(page, "דירות לפני סיום חוזה")).toBeGreaterThanOrEqual(1); // bialik (under the lock)
    expect(await tileNumber(page, "דירות פנויות")).toBeGreaterThanOrEqual(1); // herzl
    for (const name of ["תקלות", "דירות לפני סיום חוזה", "דירות פנויות"]) await expect(tile(page, name).list).toBeHidden();
    await expect(section(page, "דורש טיפול עכשיו")).toHaveCount(0);

    // The portfolio: a dial with the occupancy, and the counts in words.
    const portfolio = section(page, "התיק שלך", false);
    await expect(portfolio.getByRole("img", { name: /תפוסה/ })).toBeVisible();
    await expect(portfolio.locator(".dial-arc-ending").first()).toBeVisible(); // bialik's lease is about to end
    await expect(portfolio.getByRole("listitem").filter({ hasText: "פנויות" })).toBeVisible();

    // Income by month: this month first, and room for the next five. No past was invented, and no percent against it.
    const chart = section(page, "הכנסה צפויה לפי חודש").getByRole("list", { name: "הכנסה צפויה לפי חודש" });
    await expect(chart.getByRole("listitem")).toHaveCount(6);
    await expect(chart.getByRole("listitem").first()).toHaveClass(/is-current/);
    await expect(chart.locator(".bar-tag")).toHaveCount(1);
    await expect(section(page, "הכנסה צפויה לפי חודש")).toContainText("ההיסטוריה נבנית מהחודש");
    // The only percent on the card is the year's target (e2e/target.spec.ts).
    await expect(chart).not.toContainText("%");
    await expect(page.locator(".income-figure")).not.toContainText("%");

    // Leases ending: bialik, nobody asked the tenant yet; dizengoff (355 days) is not there.
    const ending = tile(page, "דירות לפני סיום חוזה");
    await ending.button.click();
    const bialik = ending.list.getByRole("listitem").filter({ hasText: SEED_PROPERTIES.bialik.address });
    await expect(bialik).toHaveCount(1);
    await expect(bialik).toContainText(`החוזה מסתיים בעוד ${daysLeft} ימים`);
    await expect(bialik).toContainText("עוד לא פנו לשוכר");
    await expect(bialik.getByRole("link", { name: SEED_PROPERTIES.bialik.address })).toHaveAttribute("href", `/properties/${SEED_PROPERTIES.bialik.id}#renewal`);
    // The renewal message is one tap away, ready in WhatsApp (nothing is sent from the app).
    const message = bialik.getByRole("link", { name: /^הודעה לדייר/ });
    const href = (await message.getAttribute("href")) ?? "";
    expect(href.startsWith("https://wa.me/972")).toBe(true);
    expect(decodeURIComponent(href)).toContain("לחדש את החוזה");
    await expect(ending.list.getByRole("listitem").filter({ hasText: SEED_PROPERTIES.dizengoff.address })).toHaveCount(0);
    await ending.list.getByRole("button", { name: "סגירה" }).click();
    await expect(ending.list).toBeHidden();

    // Looking for tenants: herzl (vacant in the seed).
    const vacant = tile(page, "דירות פנויות");
    await vacant.button.click();
    const herzl = vacant.list.getByRole("listitem").filter({ hasText: SEED_PROPERTIES.herzl.address });
    await expect(herzl).toHaveCount(1);
    await expect(herzl.getByRole("link", { name: SEED_PROPERTIES.herzl.address })).toHaveAttribute("href", `/properties/${SEED_PROPERTIES.herzl.id}`);
    await page.keyboard.press("Escape");
    await expect(vacant.list).toBeHidden();
    await expect(vacant.button).toBeFocused();

    // The export is off the dashboard: on the phone in the "עוד" sheet, on a desktop on the דירות screen (test below).
    if (isMobile) {
      await page.getByRole("button", { name: "עוד", exact: true }).click();
      await expect(page.getByRole("link", { name: "ייצוא כל הנתונים" })).toHaveAttribute("href", "/api/export");
      await page.getByRole("button", { name: "סגירה" }).click();
    } else {
      await expect(page.getByRole("link", { name: "ייצוא כל הנתונים" })).toHaveCount(0);
      await page.getByRole("button", { name: "חדש", exact: true }).click();
      await expect(page.getByRole("link", { name: "תקלה חדשה" })).toHaveAttribute("href", "/tickets/new");
      await page.keyboard.press("Escape");
    }

    // Three columns on a desktop (portfolio, tiles over the income card, "לטפל היום"), stacked on a phone without a sideways scroll.
    const hero = await section(page, "הכנסה צפויה לפי חודש").boundingBox();
    const bars = await chart.boundingBox();
    const income = await kpi("שכר דירה צפוי החודש").boundingBox();
    const first = await tile(page, "תקלות").root.boundingBox();
    const last = await tile(page, "דירות פנויות").root.boundingBox();
    const work = await section(page, "לטפל היום").boundingBox();
    expect(bars!.y).toBeGreaterThan(income!.y + income!.height - 1);
    expect(hero!.y).toBeGreaterThan(last!.y + last!.height - 1);
    if (isMobile) {
      expect(work!.y).toBeGreaterThan(hero!.y + hero!.height - 1);
      expect(last!.y).toBeGreaterThan(first!.y + first!.height - 1);
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
    } else {
      const portfolioBox = await portfolio.boundingBox();
      expect(portfolioBox!.x).toBeGreaterThan(hero!.x + hero!.width - 1);
      expect(work!.x + work!.width).toBeLessThan(hero!.x + 1);
      expect(Math.abs(first!.x + first!.width - hero!.x - hero!.width)).toBeLessThan(2);
      expect(Math.abs(last!.x - hero!.x)).toBeLessThan(2);
      expect(Math.abs(first!.y - last!.y)).toBeLessThan(2);
    }

    // A fault opens from its tile.
    const faults = tile(page, "תקלות");
    await faults.button.click();
    await expect(faults.list.locator(`a[href="/tickets/${SEED_TICKETS.oldClosed.id}"]`)).toHaveCount(0);
    await expect(faults.list.getByRole("link", { name: "לכל התקלות" })).toHaveAttribute("href", "/tickets");
    const leak = faults.list.getByRole("listitem").filter({ hasText: "נזילה מתחת לכיור במטבח" });
    await expect(leak).toContainText(SEED_PROPERTIES.dizengoff.address);
    await leak.getByRole("link", { name: "לטפל" }).click();
    await expect(page).toHaveURL(new RegExp(`/tickets/${SEED_TICKETS.newLeak.id}$`));
  });
});

test("the tiles say how old and how much: the oldest fault, a lease that has passed, and an apartment's empty days", async ({ page, isMobile }) => {
  const db = serviceClient();
  const tag = randomUUID().slice(0, 8);
  const today = todayInIsrael();
  const ids: string[] = [];
  const add = async (row: object) => {
    const { data, error } = await db.from("properties").insert({ city: "חולון", ...row }).select("id").single();
    expect(error).toBeNull();
    ids.push(data!.id);
    return data!.id as string;
  };
  // The locks: other specs count rows, and read the seed's leases.
  await withLock(ROW_COUNTS_LOCK, async () => {
  try {
    await add({ address: `ריקה ${tag}`, status: "vacant", asking_price: 6500, vacant_since: addDays(today, -21) });
    const unknown = await add({ address: `למכירה ${tag}`, status: "vacant", asking_price: 2600000 });
    const over = await add({ address: `נגמר ${tag}`, status: "occupied" });
    await db.from("leases").insert({ property_id: over, rent: 5000, end_date: addDays(today, -100) });
    await page.goto("/");

    await expect(tile(page, "תקלות").root.locator(".pop-tile-detail")).toContainText("הישנה ביותר:");
    await expect(tile(page, "דירות לפני סיום חוזה").root.locator(".pop-tile-detail")).toContainText("כבר הסתיי");
    await expect(tile(page, "דירות פנויות").root.locator(".pop-tile-detail")).toContainText("₪ בחודש");
    for (const d of await page.locator(".pop-tile-detail").all()) await expect(d).toBeVisible();

    const faults = tile(page, "תקלות");
    await faults.button.click();
    await expect(faults.list).toContainText(/חדשה:\s\d/);
    await faults.list.getByRole("button", { name: "סגירה" }).click();

    const ending = tile(page, "דירות לפני סיום חוזה");
    await ending.button.click();
    const passed = ending.list.getByRole("listitem").filter({ hasText: `נגמר ${tag}` });
    await expect(passed).toContainText("החוזה הסתיים לפני 100 יום");
    await expect(passed.getByRole("link", { name: "לחידוש או לסיום" })).toHaveAttribute("href", `/properties/${over}/end`);
    await ending.list.getByRole("button", { name: "סגירה" }).click();

    const vacant = tile(page, "דירות פנויות");
    await vacant.button.click();
    const row = (name: string) => vacant.list.getByRole("listitem").filter({ hasText: `${name} ${tag}` });
    await expect(row("ריקה")).toContainText("ריקה 21 יום");
    await expect(row("ריקה")).toContainText("6,500 ₪");
    await expect(row("ריקה").getByRole("link", { name: "לפרסום" })).toBeVisible();
    // A sale price is not a rent, and nobody said since when it is empty.
    await expect(row("למכירה")).toContainText("חסר שכר מבוקש");
    await expect(row("למכירה")).toContainText("חסר תאריך פינוי");
    await expect(row("למכירה").getByRole("link", { name: "השלמת פרטים" })).toHaveAttribute("href", `/properties/${unknown}/edit`);
    if (isMobile) expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);

    // The date is filled in on the apartment's form.
    await row("למכירה").getByRole("link", { name: "השלמת פרטים" }).click();
    await page.getByLabel("פנויה מאז").fill(addDays(today, -5));
    await page.getByRole("button", { name: "שמירת השינויים" }).click();
    await expect(page).toHaveURL(new RegExp(`/properties/${unknown}\\?updated=1`));
    const { data } = await db.from("properties").select("vacant_since").eq("id", unknown).single();
    expect(data!.vacant_since).toBe(addDays(today, -5));
  } finally {
    await db.from("leases").delete().in("property_id", ids);
    await db.from("properties").delete().in("id", ids);
  }
  });
});

test("resting the mouse on a tile opens its list, leaving closes it, a click keeps it; the tiles never move", async ({ page, isMobile }) => {
  test.skip(isMobile, "hover is a desktop thing; the phone taps in the test above");
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  const names = ["תקלות", "דירות לפני סיום חוזה", "דירות פנויות"];
  // Without what <Glass> adds as it loads (a canvas, its marker, React's placeholder): none of them takes room.
  const boxes = () =>
    page.locator(".pop-tile-button, #home-todo").evaluateAll((els) =>
      els.flatMap((el) => [el, ...[...el.children].filter((c) => !c.matches("canvas, i[hidden], template"))].map((e) => { const r = e.getBoundingClientRect(); return [r.x, r.y, r.width, r.height]; })),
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

test("the amount opens what it is made of; a recorded month gets its bar and the changes since", async ({ page, isMobile }) => {
  test.setTimeout(90_000);
  const db = serviceClient();
  const today = todayInIsrael();
  const lastMonth = `${addDays(`${today.slice(0, 7)}-01`, -1).slice(0, 7)}-01`;
  const tag = randomUUID().slice(0, 8);
  const ids: string[] = [];
  await withLock(BIALIK_LEASE_LOCK, () => withLock(ROW_COUNTS_LOCK, async () => {
    try {
      for (const [name, lease] of [
        ["בתוקף", { rent: 5000 }],
        ["עתידי", { rent: 7000, start_date: addDays(today, 5) }],
        ["נגמר", { rent: 6000, end_date: addDays(today, -5) }],
      ] as const) {
        const { data } = await db.from("properties").insert({ address: `${name} ${tag}`, city: "חולון", status: "occupied" }).select("id").single();
        ids.push(data!.id);
        await db.from("leases").insert({ property_id: data!.id, ...lease });
      }
      await page.goto("/");
      const income = section(page, "הכנסה צפויה לפי חודש");
      const figure = income.getByRole("button", { name: /^שכר דירה צפוי החודש/ });
      await expect(figure).toContainText(/לפי \d+ מתוך \d+ חוזים פעילים/);
      const parts = income.getByRole("group", { name: "ממה מורכב הסכום" });
      await expect(parts).toBeHidden();
      await figure.click();
      for (const title of ["חוזים שבתוקף היום", "הסתיימו ועוד לא חודשו", "עוד לא התחילו"]) {
        await expect(parts.getByRole("listitem").filter({ hasText: title })).toContainText("₪");
      }
      await expect(parts).toContainText("מהחודש הבא");
      if (isMobile) expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);

      // Opening the dashboard recorded this month. With a month before it, there is something to compare with.
      const { data: saved } = await db.from("month_rents").select("rent").eq("property_id", ids[0]);
      expect(saved!.map((r) => Number(r.rent))).toEqual([5000]);
      await db.from("month_rents").insert([
        { month: lastMonth, property_id: ids[0], rent: 4500 },
        { month: lastMonth, property_id: ids[2], rent: 6000 },
      ]);
      await page.reload();
      await figure.click();
      const change = (name: string) => parts.getByRole("listitem").filter({ hasText: `${name} ${tag}` });
      await expect(change("בתוקף")).toContainText("השכר השתנה");
      await expect(change("בתוקף")).toContainText("+500 ₪");
      await expect(change("נגמר")).toContainText("ירדה");
      const bars = income.getByRole("list", { name: "הכנסה צפויה לפי חודש" }).getByRole("listitem");
      await expect(bars).toHaveCount(6);
      await expect(bars.nth(0)).toContainText("10,500 ₪");
      await expect(bars.nth(1)).toHaveClass(/is-current/);
      await expect(income).toContainText("ההיסטוריה נשמרת מאז");
    } finally {
      await db.from("month_rents").delete().eq("month", lastMonth);
      await db.from("leases").delete().in("property_id", ids);
      await db.from("properties").delete().in("id", ids);
    }
  }));
});

test("מה חסר leads to each missing thing, and its line goes away when it is filled in", async ({ page, isMobile }) => {
  test.setTimeout(90_000);
  const db = serviceClient();
  const tag = randomUUID().slice(0, 8);
  let owner = "", home = "";
  await withLock(ROW_COUNTS_LOCK, async () => {
    try {
      owner = (await db.from("owners").insert({ name: `בעלים ${tag}` }).select("id").single()).data!.id;
      home = (await db.from("properties").insert({ address: `חסרה ${tag}`, city: "חולון", status: "vacant", owner_id: owner }).select("id").single()).data!.id;
      await page.goto("/");
      const missing = tile(page, "מה חסר");
      await missing.button.click();
      const line = (name: string) => missing.list.getByRole("listitem").filter({ hasText: name });
      await expect(line("תאריך פינוי")).toContainText(/פנוי(ה|ות).* מתוך \d+/);
      const box = (await missing.list.boundingBox())!;
      expect(box.x).toBeGreaterThanOrEqual(0);
      if (isMobile) expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
      else expect(box.y).toBeGreaterThanOrEqual(0); // it opens upwards, inside the window

      await line("טלפון של בעל הדירה").getByRole("link", { name: "להשלמה" }).click();
      await expect(page).toHaveURL(/\/properties\?missing=owner_phones$/);
      const row = page.getByRole("main").getByRole("listitem").filter({ hasText: `חסרה ${tag}` });
      await expect(row).toContainText(`בעלים ${tag}`);
      await row.getByRole("link", { name: "להשלמה" }).click();
      await expect(page).toHaveURL(new RegExp(`/properties/${home}#owner$`));
      const phone = page.getByLabel(`טלפון של בעלים ${tag}`);
      await phone.fill("123");
      await page.getByRole("button", { name: "שמירת הטלפון" }).click();
      await expect(page.locator(".field-error")).toContainText("לא נראה תקין");
      await phone.fill("052-1234567");
      await page.getByRole("button", { name: "שמירת הטלפון" }).click();
      await expect(phone).toHaveCount(0);
      expect((await db.from("owners").select("phone").eq("id", owner).single()).data!.phone).toBe("052-1234567");
      await page.goto("/properties?missing=owner_phones");
      await expect(page.getByRole("heading", { name: "דירות", level: 1 })).toBeVisible();
      await expect(row).toHaveCount(0);
      await page.goto("/properties?missing=dates");
      await expect(row.getByRole("link", { name: "להשלמה" })).toHaveAttribute("href", `/properties/${home}/edit`);
    } finally {
      if (home) await db.from("properties").delete().eq("id", home);
      if (owner) await db.from("owners").delete().eq("id", owner);
    }
  });
});

test("on a laptop screen the diary's form shows without scrolling, and the chart's tag is clear of a six-digit income", async ({ page, isMobile }) => {
  test.skip(isMobile, "the phone scrolls");
  for (const [width, height] of [
    [1366, 900],
    [1891, 907],
  ]) {
    await page.setViewportSize({ width, height });
    await page.goto("/");
    await page.waitForLoadState("networkidle"); // the edits below must come after React has taken over
    await page.locator(".kpi-hero .kpi-value .ltr").evaluate((el) => (el.textContent = "235,610 ₪"));
    await page.locator(".bar-tag").evaluate((el) => (el.textContent = "235,610 ₪"));
    const number = (await page.locator(".kpi-hero .kpi-value").boundingBox())!;
    const tag = (await page.locator(".bar-tag").boundingBox())!;
    const card = (await section(page, "הכנסה צפויה לפי חודש").boundingBox())!;
    expect(tag.y).toBeGreaterThanOrEqual(number.y + number.height - 1);
    expect(tag.x).toBeGreaterThan(card.x);
    expect(tag.x + tag.width).toBeLessThan(card.x + card.width);
    expect(await page.evaluate(() => document.documentElement.scrollHeight - window.innerHeight)).toBeLessThanOrEqual(0);
    const form = (await page.getByRole("form", { name: "רישום ביומן" }).boundingBox())!;
    expect(form.y + form.height).toBeLessThan(height);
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
      const details = form.getByRole("button", { name: "עוד פרטים" });
      if ((more.kind || more.date || more.time || more.who) && (await details.isVisible())) await details.click();
      if (more.kind) await form.getByLabel("סוג").selectOption({ label: more.kind });
      if (more.date) await form.getByLabel(/^תאריך/).fill(more.date);
      if (more.time) await form.getByLabel(/^שעה/).fill(more.time);
      if (more.who) await form.getByLabel("למי").selectOption({ label: more.who });
      await form.getByRole("button", { name: "הוספה" }).click();
    };

    // One field and a button; the kind, the day, the hour and the person wait under "עוד פרטים".
    for (const label of ["סוג", /^תאריך/, /^שעה/, "למי"]) await expect(form.getByLabel(label)).toBeHidden();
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
    await expect(form.getByLabel("סוג")).toBeHidden(); // saved: back to one field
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

test("לטפל היום brings the faults, the owner approvals and the leases together, each with one button", async ({ page, context, isMobile }) => {
  const db = serviceClient();
  const tag = randomUUID().slice(0, 8);
  const today = todayInIsrael();
  await context.route("https://wa.me/**", (route) => route.fulfill({ body: "ok" }));
  await withLock(ROW_COUNTS_LOCK, async () => {
    const must = async <T,>(q: PromiseLike<{ data: T; error: unknown }>) => {
      const { data, error } = await q;
      expect(error).toBeNull();
      return data!;
    };
    let owner: { id: string } | undefined, home: { id: string } | undefined;
    try {
      owner = await must(db.from("owners").insert({ name: `בעלים ${tag}`, phone: "0521234567" }).select("id").single());
      home = await must(db.from("properties").insert({ address: `רשימה ${tag}`, city: "חולון", status: "occupied", owner_id: owner!.id }).select("id").single());
      const property_id = home!.id;
      await must(db.from("leases").insert({ property_id, rent: 5000, end_date: addDays(today, -4) }).select("id"));
      const add = (row: object) => must(db.from("tickets").insert({ property_id, category: "חשמל", opened_by: "staff", ...row }).select("id").single());
      const approval = await add({ description: `יקרה ${tag}`, status: "awaiting_owner", estimated_cost: 900 });
      const fresh = await add({ description: `טרייה ${tag}`, status: "new" });
      await page.goto("/");

      const todo = section(page, "לטפל היום");
      const group = (name: string) => todo.locator(".diary-group").filter({ has: page.getByRole("heading", { name, exact: true }) });
      const row = (name: string, text: string) => group(name).getByRole("listitem").filter({ hasText: text });
      const actions = (r: Locator) => r.locator(".btn");

      const over = row("דחוף ולא טופל", `רשימה ${tag}`);
      await expect(over).toContainText("הסתיים לפני 4 ימים");
      await expect(actions(over)).toHaveCount(1);
      await expect(over.getByRole("link", { name: "לטפל" })).toHaveAttribute("href", `/properties/${property_id}/end`);

      const isNew = row("מחכה לטיפול", `טרייה ${tag}`);
      await expect(isNew).toContainText("תקלה חדשה");
      await expect(isNew.getByRole("link", { name: "לטפל" })).toHaveAttribute("href", `/tickets/${fresh!.id}`);

      // The owner's approval message is ready; once it was opened, the step left is on the fault itself.
      const waits = row("מחכה לטיפול", `יקרה ${tag}`);
      await expect(waits).toContainText("מחכה לבעל הדירה");
      await expect(actions(waits)).toHaveCount(1);
      const message = waits.getByRole("link", { name: /^הודעה לבעל הדירה/ });
      const href = (await message.getAttribute("href"))!;
      expect(href.startsWith("https://wa.me/972521234567")).toBe(true);
      expect(decodeURIComponent(href)).toContain("נשמח לאישור שלך");
      const popup = context.waitForEvent("page");
      await message.click();
      await (await popup).close();
      await expect
        .poll(async () => (await db.from("ticket_events").select("kind").eq("ticket_id", approval!.id)).data)
        .toEqual([{ kind: "owner_message" }]);
      await page.reload();
      await expect(waits.getByRole("link", { name: "לטפל" })).toHaveAttribute("href", `/tickets/${approval!.id}`);
      await expect(actions(waits)).toHaveCount(1);
      if (isMobile) expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
    } finally {
      if (home) {
        await db.from("tickets").delete().eq("property_id", home.id);
        await db.from("leases").delete().eq("property_id", home.id);
        await db.from("properties").delete().eq("id", home.id);
      }
      if (owner) await db.from("owners").delete().eq("id", owner.id);
    }
  });
});

test("קידום העסק opens from the menu, not the dashboard; it lists the company's posts, and העתקה copies one", async ({ page, context, isMobile }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.goto("/");
  await expect(page.getByRole("main").getByRole("link", { name: /קידום/ })).toHaveCount(0);
  if (isMobile) await page.getByRole("button", { name: "עוד", exact: true }).click();
  await page.getByRole("link", { name: "קידום העסק", exact: true }).click();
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

test("Li downloads the export from the דירות screen", async ({ page, isMobile }) => {
  test.skip(isMobile, "the full download is checked once, on desktop");
  test.setTimeout(90_000);
  await page.goto("/properties");
  const download = page.waitForEvent("download");
  await page.getByRole("link", { name: "ייצוא כל הנתונים" }).click();
  expect((await download).suggestedFilename()).toMatch(/^fliter-export-\d{4}-\d{2}-\d{2}\.zip$/);
});
