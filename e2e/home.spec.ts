import { expect, test, type Page } from "@playwright/test";
import { daysBetween, todayInIsrael } from "../lib/leases/reminders";
import { SEED_LEASES, SEED_PROPERTIES, SEED_TICKETS, SEED_USERS } from "../tests/fixtures/seed";
import { serviceClient } from "../tests/db/env";
import { greetingFor, signInAs } from "./helpers/auth";
import { BIALIK_LEASE_LOCK, withLock } from "./helpers/lock";

// The morning screen (Task 11), desktop and mobile, on the seed data (after `npx supabase db reset`).
// Other specs create tickets in parallel, so the assertions look only at the seed rows (by their links).

const SEED_TICKET_IDS = Object.values(SEED_TICKETS).map((t) => t.id);
const section = (page: Page, name: string) => page.getByRole("region", { name, exact: true });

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

test("the morning screen shows today's faults and the bialik end120 reminder", async ({ page, isMobile }) => {
  test.setTimeout(90_000);
  await withLock(BIALIK_LEASE_LOCK, async () => {
    const { data: lease } = await serviceClient().from("leases").select("end_date").eq("id", SEED_LEASES.bialikActive.id).single();
    const daysLeft = daysBetween(todayInIsrael(), lease!.end_date as string); // 100 in the seed

    await page.goto("/");
    await expect(page.getByRole("heading", { name: "היום", level: 1 })).toBeVisible();
    await expect(page.getByText(greetingFor(SEED_USERS.li.name))).toBeVisible();

    // Exactly one new fault in the seed: the leak on dizengoff.
    await expect(section(page, "תקלות חדשות").getByRole("link").first()).toBeVisible();
    expect(await seedTicketLinks(page, "תקלות חדשות")).toEqual([SEED_TICKETS.newLeak.id]);
    const leak = section(page, "תקלות חדשות").getByRole("link").filter({ hasText: "נזילה מתחת לכיור במטבח" });
    await expect(leak).toHaveAttribute("href", `/tickets/${SEED_TICKETS.newLeak.id}`);
    await expect(section(page, "תקלות חדשות")).toContainText(SEED_PROPERTIES.dizengoff.address);

    // Open longest: the electric fault, with a vendor for 12 days, comes before the other seed faults.
    const longest = await seedTicketLinks(page, "תקלות פתוחות הכי הרבה זמן");
    expect(longest[0]).toBe(SEED_TICKETS.bialikElectric.id);
    expect(longest).not.toContain(SEED_TICKETS.oldClosed.id);
    await expect(
      section(page, "תקלות פתוחות הכי הרבה זמן").getByRole("listitem").filter({ hasText: "שקע בסלון לא עובד" }),
    ).toContainText("פתוחה 12 ימים");

    // No seed fault is above its owner's limit (300 and 400, limit 500).
    expect(await seedTicketLinks(page, "ממתינות לאישור בעל הדירה")).toEqual([]);

    // Scheduled for today 14:00: the AC fault.
    expect(await seedTicketLinks(page, "נקבעו להיום")).toEqual([SEED_TICKETS.bialikAc.id]);
    await expect(section(page, "נקבעו להיום")).toContainText("14:00");

    // Reminders: bialik's end120, with the apartment, linking to its card.
    const reminders = section(page, "תזכורות");
    const bialik = reminders.getByRole("listitem").filter({ hasText: SEED_PROPERTIES.bialik.address });
    await expect(bialik).toHaveCount(1);
    await expect(bialik).toContainText(`החוזה מסתיים בעוד ${daysLeft} ימים`);
    await expect(bialik.getByRole("link")).toHaveAttribute("href", `/properties/${SEED_PROPERTIES.bialik.id}`);
    await expect(reminders.getByRole("listitem").filter({ hasText: SEED_PROPERTIES.dizengoff.address })).toHaveCount(0);

    // The KPI row: counts that include the seed rows (other specs add tickets in parallel, so "at least"),
    // each linking to its list or to its section below.
    const kpis = page.getByRole("navigation", { name: "מספרים להיום" });
    const kpiCount = async (label: string) => {
      const card = kpis.getByRole("link").filter({ hasText: label });
      await expect(card).toHaveCount(1);
      return Number(await card.locator(".kpi-value").innerText());
    };
    expect(await kpiCount("תקלות חדשות")).toBeGreaterThanOrEqual(1); // the seed leak
    expect(await kpiCount("תקלות פתוחות")).toBeGreaterThanOrEqual(3); // leak, electric, AC
    expect(await kpiCount("נקבעו להיום")).toBeGreaterThanOrEqual(1); // the AC visit at 14:00
    expect(await kpiCount("תזכורות")).toBeGreaterThanOrEqual(1); // bialik's end120 (under the lock)
    expect(await kpiCount("ממתינות לבעל הדירה")).toBeGreaterThanOrEqual(0);
    // The KPI counts match the sections below for the lists the seed controls.
    expect(await kpiCount("תזכורות")).toBe(await section(page, "תזכורות").getByRole("listitem").count());
    const kpiHref = (label: string) => kpis.getByRole("link").filter({ hasText: label });
    await expect(kpiHref("תקלות חדשות")).toHaveAttribute("href", "/tickets?status=new");
    await expect(kpiHref("תקלות פתוחות")).toHaveAttribute("href", "/tickets");
    await expect(kpiHref("ממתינות לבעל הדירה")).toHaveAttribute("href", "#home-owner");
    await expect(kpiHref("תזכורות")).toHaveAttribute("href", "#home-reminders");
    await expect(kpiHref("נקבעו להיום")).toHaveAttribute("href", "#home-today");

    // Every section is there; one with nothing in it says so calmly.
    for (const name of ["תקלות חדשות", "תקלות פתוחות הכי הרבה זמן", "ממתינות לאישור בעל הדירה", "תזכורות", "נקבעו להיום"]) {
      await expect(section(page, name)).toBeVisible();
    }
    const approvals = section(page, "ממתינות לאישור בעל הדירה");
    if ((await approvals.getByRole("link").count()) === 0) await expect(approvals).toContainText("אין כרגע");

    // On the phone the export sits in the "עוד" sheet of the tab bar.
    if (isMobile) await page.getByRole("button", { name: "עוד" }).click();
    await expect(page.getByRole("link", { name: "ייצוא כל הנתונים" })).toHaveAttribute("href", "/api/export");
    if (isMobile) await page.getByRole("button", { name: "סגירה" }).click();

    // Desktop: sections side by side. Mobile: stacked, and no horizontal scroll at 375px.
    const a = await section(page, "תקלות חדשות").boundingBox();
    const b = await section(page, "תקלות פתוחות הכי הרבה זמן").boundingBox();
    if (isMobile) {
      expect(b!.y).toBeGreaterThan(a!.y + a!.height - 1);
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
    } else {
      expect(Math.abs(b!.y - a!.y)).toBeLessThan(2);
    }

    // Each row opens its page.
    await leak.click();
    await expect(page).toHaveURL(new RegExp(`/tickets/${SEED_TICKETS.newLeak.id}$`));
  });
});

test("the new-faults KPI opens the list of new faults, with the seed leak in it", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("navigation", { name: "מספרים להיום" }).getByRole("link").filter({ hasText: "תקלות חדשות" }).click();
  await expect(page).toHaveURL(/\/tickets\?status=new$/);
  await expect(page.getByRole("link", { name: "חדשה", exact: true })).toHaveAttribute("aria-current", "true");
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
      const card = page.getByRole("navigation", { name: "מספרים להיום" }).getByRole("link").first();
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
