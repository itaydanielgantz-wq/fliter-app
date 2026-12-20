import fs from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { expect, test, type Page } from "@playwright/test";
import { PRIVATE_BUCKET, SEED_LEASES, SEED_PROPERTIES, SEED_TICKETS } from "../tests/fixtures/seed";
import { serviceClient } from "../tests/db/env";
import { formatIsraelDate } from "../lib/tenant/format";
import { withLock } from "./helpers/lock";

// The public tenant link (Review Focus 5). Mutating tests use the dizengoff token only (property.spec
// regenerates bialik's). They run on the mobile project only (the tenant is on a phone), one after another,
// so the rate-limit rows and the regenerated token never race between projects. Tests that open the
// dizengoff link take a cross-worker lock, so the token regeneration test never runs at the same moment.

const PHOTO = path.join(__dirname, "fixtures", "photo.jpg");
const TOKEN = SEED_LEASES.dizengoffActive.token;
const dizengoff = SEED_PROPERTIES.dizengoff;
const LOCK = "dizengoff-token";

const INVALID = "הקישור לא תקין";
const ENDED = "הקישור כבר לא פעיל, דברו עם טל ולי";
const RATE = "שלחתם הרבה תקלות בשעה האחרונה, נסו שוב מאוחר יותר או התקשרו לטל ולי";
const SENT = "התקלה נשלחה לטל ולי";

const myFaults = (page: Page) => page.getByRole("region", { name: "התקלות שלי" });
const openFault = (page: Page) => page.getByRole("region", { name: "פתיחת תקלה" });

async function fillForm(page: Page, description: string) {
  const form = openFault(page);
  await form.getByRole("radio", { name: "מים ואינסטלציה" }).check();
  await form.getByLabel("מה קרה?").fill(description);
}

test("the tenant link shows the address and only this lease's faults", async ({ page }) => {
  const { data: leak } = await serviceClient().from("tickets").select("created_at").eq("id", SEED_TICKETS.newLeak.id).single();

  await withLock(LOCK, async () => {
    const res = await page.goto(`/t/${TOKEN}`);
    expect(res?.headers()["referrer-policy"]).toBe("no-referrer");
    await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", /noindex/);

    await expect(page.getByRole("heading", { level: 1 })).toHaveText(dizengoff.address);
    await expect(page.getByText(`${dizengoff.city}, דירה ${dizengoff.unit}`)).toBeVisible();

    const list = myFaults(page);
    const leakItem = list.getByRole("listitem").filter({ hasText: "נזילה מתחת לכיור במטבח" });
    await expect(leakItem).toContainText("מים ואינסטלציה");
    await expect(leakItem).toContainText("חדשה");
    await expect(leakItem).toContainText(formatIsraelDate(leak!.created_at as string));
    // The closed fault from the earlier (ended) lease on the same apartment is never shown.
    await expect(list).not.toContainText("תריס בחדר השינה תקוע");
    await expect(list).not.toContainText("תריסים ונגרות");
    await expect(list).not.toContainText("סגורה");
    await expect(page.getByText("תריס בחדר השינה תקוע")).toHaveCount(0);

    // The form is there, with all six categories.
    const form = openFault(page);
    for (const c of ["מים ואינסטלציה", "חשמל", "מזגן", "תריסים ונגרות", "מכשירי חשמל", "אחר"]) {
      await expect(form.getByRole("radio", { name: c, exact: true })).toBeAttached();
    }
    await expect(form.getByRole("button", { name: "שליחה" })).toBeVisible();

    // Works at 375px: nothing sticks out sideways.
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow).toBeLessThanOrEqual(0);
  });
});

test("an ended lease's link says it is no longer active and shows nothing else", async ({ page }) => {
  await page.goto(`/t/${SEED_LEASES.dizengoffEnded.token}`);
  await expect(page.getByText(ENDED)).toBeVisible();
  await expect(page.getByText(dizengoff.address)).toHaveCount(0);
  await expect(page.getByText("תריס בחדר השינה תקוע")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "שליחה" })).toHaveCount(0);
});

test("an unknown token says the link is not valid", async ({ page }) => {
  await page.goto(`/t/not-a-real-token-${randomUUID()}`);
  await expect(page.getByText(INVALID)).toBeVisible();
  await expect(page.getByRole("button", { name: "שליחה" })).toHaveCount(0);
});

test("a 6th photo is refused with a Hebrew message and nothing is sent", async ({ page }) => {
  const description = `בדיקת שש תמונות ${randomUUID()}`;
  const buffer = fs.readFileSync(PHOTO);
  await withLock(LOCK, async () => {
    await page.goto(`/t/${TOKEN}`);
    await fillForm(page, description);
    const files = Array.from({ length: 6 }, (_, i) => ({ name: `photo-${i + 1}.jpg`, mimeType: "image/jpeg", buffer }));
    await openFault(page).getByLabel("תמונות (עד 5)").setInputFiles(files);
    await expect(openFault(page).getByRole("alert")).toHaveText("אפשר לצרף עד 5 תמונות");
    await openFault(page).getByRole("button", { name: "שליחה" }).click();
    await expect(openFault(page).getByRole("alert")).toHaveText("אפשר לצרף עד 5 תמונות");
    await expect(page.getByText(SENT)).toHaveCount(0);
  });
  const { data } = await serviceClient().from("tickets").select("id").eq("description", description);
  expect(data).toHaveLength(0);
});

test.describe("submitting (mobile only, one at a time)", () => {
  test.describe.configure({ mode: "serial" });
  test.skip(({ isMobile }) => !isMobile, "Mutating tenant-link tests run on one project so they never race");

  test("a submission with one photo opens a new fault from the tenant", async ({ page }) => {
    const db = serviceClient();
    const description = `נזילה בדיקה ${randomUUID()}`;
    const startedAt = new Date().toISOString();
    try {
      await page.goto(`/t/${TOKEN}`);
      await fillForm(page, description);
      await openFault(page).getByLabel("תמונות (עד 5)").setInputFiles(PHOTO);
      await openFault(page).getByRole("button", { name: "שליחה" }).click();
      await expect(openFault(page).getByRole("status")).toHaveText(SENT);

      const { data: tickets } = await db
        .from("tickets")
        .select("id, property_id, lease_id, category, status, opened_by")
        .eq("description", description);
      expect(tickets).toHaveLength(1);
      const t = tickets![0];
      expect(t).toMatchObject({
        property_id: dizengoff.id,
        lease_id: SEED_LEASES.dizengoffActive.id,
        category: "מים ואינסטלציה",
        status: "new",
        opened_by: "tenant",
      });

      const { data: events } = await db.from("ticket_events").select("kind, text, by_user").eq("ticket_id", t.id);
      expect(events).toEqual([{ kind: "opened", text: "נפתחה על ידי הדייר", by_user: null }]);

      const { data: photos } = await db.from("ticket_photos").select("path").eq("ticket_id", t.id);
      expect(photos).toHaveLength(1);
      expect(photos![0].path).toMatch(new RegExp(`^tickets/${t.id}/[0-9a-f-]{36}\\.jpg$`));
      const { data: file, error: fileError } = await db.storage.from(PRIVATE_BUCKET).download(photos![0].path as string);
      expect(fileError).toBeNull();
      expect(file!.size).toBeGreaterThan(0);

      const { count } = await db
        .from("tenant_submissions")
        .select("id", { count: "exact", head: true })
        .eq("token", TOKEN)
        .gte("at", startedAt);
      expect(count).toBe(1);

      // It shows straight away in "התקלות שלי".
      await expect(myFaults(page).getByRole("listitem").filter({ hasText: description })).toContainText("חדשה");
    } finally {
      const { data: tickets } = await db.from("tickets").select("id").eq("description", description);
      for (const { id } of tickets ?? []) {
        const { data: photos } = await db.from("ticket_photos").select("path").eq("ticket_id", id);
        if (photos?.length) await db.storage.from(PRIVATE_BUCKET).remove(photos.map((p) => p.path as string));
        await db.from("tickets").delete().eq("id", id); // photos and events cascade
      }
      await db.from("tenant_submissions").delete().eq("token", TOKEN).gte("at", startedAt);
    }
  });

  test("the 6th submission in an hour gets the rate-limit message", async ({ page }) => {
    const db = serviceClient();
    const description = `בדיקת הגבלה ${randomUUID()}`;
    const { data: rows, error } = await db
      .from("tenant_submissions")
      .insert(Array.from({ length: 5 }, () => ({ token: TOKEN })))
      .select("id");
    if (error) throw new Error(error.message);
    try {
      await page.goto(`/t/${TOKEN}`);
      await fillForm(page, description);
      await openFault(page).getByRole("button", { name: "שליחה" }).click();
      await expect(openFault(page).getByRole("alert")).toHaveText(RATE);
      await expect(page.getByText(SENT)).toHaveCount(0);
      const { data } = await db.from("tickets").select("id").eq("description", description);
      expect(data).toHaveLength(0);
    } finally {
      await db.from("tenant_submissions").delete().in("id", rows!.map((r) => r.id));
      const { data } = await db.from("tickets").select("id").eq("description", description);
      for (const { id } of data ?? []) await db.from("tickets").delete().eq("id", id);
    }
  });

  test("after the token is regenerated, the old link is not valid", async ({ page }) => {
    const db = serviceClient();
    const leaseId = SEED_LEASES.dizengoffActive.id;
    const fresh = `e2e-${randomUUID().replaceAll("-", "")}`;
    await withLock(LOCK, async () => {
      try {
        const { error } = await db.from("leases").update({ token: fresh }).eq("id", leaseId);
        if (error) throw new Error(error.message);
        await page.goto(`/t/${TOKEN}`);
        await expect(page.getByText(INVALID)).toBeVisible();
        await expect(page.getByText(dizengoff.address)).toHaveCount(0);
        await page.goto(`/t/${fresh}`);
        await expect(page.getByRole("heading", { level: 1 })).toHaveText(dizengoff.address);
      } finally {
        const { error } = await db.from("leases").update({ token: TOKEN }).eq("id", leaseId);
        if (error) throw new Error(`restoring the seed token failed: ${error.message}`);
      }
    });
  });
});
