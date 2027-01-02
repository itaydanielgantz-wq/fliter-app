import fs from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { expect, test, type Page } from "@playwright/test";
import { PRIVATE_BUCKET, SEED_LEASES, SEED_PROPERTIES, SEED_TENANTS, SEED_TICKETS } from "../tests/fixtures/seed";
import { serviceClient } from "../tests/db/env";
import { formatIsraelDate } from "../lib/tenant/format";
import { signInAs } from "./helpers/auth";
import { acquireLock, withLock } from "./helpers/lock";
import { openTenantLink, TENANT_CODE } from "./helpers/tenant";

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
    await openTenantLink(page);

    await expect(page.getByRole("heading", { level: 1 })).toHaveText(dizengoff.address);
    await expect(page.getByText(`דירה ${dizengoff.unit}, ${dizengoff.city}`)).toBeVisible();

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
    await openTenantLink(page);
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

const phoneField = (page: Page) => page.getByLabel("מספר הטלפון שלכם");
const next = (page: Page) => page.getByRole("button", { name: "המשך" });
const enter = (page: Page) => page.getByRole("button", { name: "כניסה", exact: true });
const problem = (page: Page) => page.getByRole("main").getByRole("alert");
const clearCode = () => serviceClient().from("tenant_codes").delete().eq("lease_id", SEED_LEASES.dizengoffActive.id);
const clearTries = () => serviceClient().from("tenant_submissions").delete().eq("token", `phone:${TOKEN}`);

test.describe("the first screens ask for the tenant's phone and code (mobile only, one at a time)", () => {
  test.describe.configure({ mode: "serial" });
  test.skip(({ isMobile }) => !isMobile, "It counts wrong tries on one link, so it runs on one project");

  test("nothing about the apartment shows before a match, and another tenant's phone is refused", async ({ page }) => {
    await withLock(LOCK, async () => {
      await clearTries();
      try {
        const res = await page.goto(`/t/${TOKEN}`);
        // Not in the page and not in the data sent with it either.
        const html = await res!.text();
        for (const secret of [dizengoff.address, SEED_TENANTS.dana.name, SEED_TENANTS.dana.phone, "נזילה מתחת לכיור"]) {
          expect(html).not.toContain(secret);
        }
        await phoneField(page).fill(SEED_TENANTS.roni.phone);
        await next(page).click();
        await expect(page.getByRole("main").getByRole("alert")).toHaveText("המספר לא מתאים לקישור הזה. בדקו אותו, או דברו עם טל ולי");
        await expect(phoneField(page)).toHaveValue(SEED_TENANTS.roni.phone);
        await expect(page.getByText(dizengoff.address)).toHaveCount(0);

        // The right phone, in another form, is not enough either.
        await phoneField(page).fill("+972 50 123 4567");
        await next(page).click();
        await expect(page.getByRole("heading", { level: 1 })).toHaveText(/בחירת קוד קבוע|הקוד שלכם/);
        await page.reload();
        await expect(phoneField(page)).toBeVisible();
      } finally {
        await clearTries();
      }
    });
  });

  test("the first entry chooses a code, later ones ask for the phone and that code, and a reset starts over", async ({ page, browser }) => {
    test.slow();
    const db = serviceClient();
    const typePhone = async (p: Page) => {
      await p.goto(`/t/${TOKEN}`);
      await phoneField(p).fill(SEED_TENANTS.dana.phone);
      await next(p).click();
    };
    await withLock(LOCK, async () => {
      await clearTries();
      await clearCode();
      try {
        await typePhone(page);
        const choose = async (code: string, again = code) => {
          await page.getByLabel("קוד חדש").fill(code);
          await page.getByLabel("הקוד שוב").fill(again);
          await page.getByRole("button", { name: "שמירת הקוד וכניסה" }).click();
        };
        await choose("123");
        await expect(problem(page)).toHaveText("הקוד צריך להיות 6 ספרות");
        await choose("123456");
        await expect(problem(page)).toContainText("קל מדי לניחוש");
        await choose(TENANT_CODE, "482916");
        await expect(problem(page)).toHaveText("שני הקודים לא זהים. הקלידו את אותו קוד פעמיים");
        await choose(TENANT_CODE);
        await expect(page.getByRole("heading", { level: 1 })).toHaveText(dizengoff.address);
        // The same visit goes on without asking again; no code or phone is kept on the phone.
        await page.reload();
        await expect(page.getByRole("heading", { level: 1 })).toHaveText(dizengoff.address);
        const { data: saved } = await db.from("tenant_codes").select("phone_key, code_hash").eq("lease_id", SEED_LEASES.dizengoffActive.id);
        expect(saved).toHaveLength(1);
        expect(saved![0].code_hash).not.toContain(TENANT_CODE);

        // A later entry: the phone and then the code.
        const oldVisit = await page.context().cookies();
        await page.context().clearCookies();
        await typePhone(page);
        await page.getByLabel("קוד אישי").fill("999999");
        await enter(page).click();
        await expect(problem(page)).toContainText("הקוד לא נכון");
        await expect(page.getByText(dizengoff.address)).toHaveCount(0);
        await page.getByLabel("קוד אישי").fill(TENANT_CODE);
        await enter(page).click();
        await expect(page.getByRole("heading", { level: 1 })).toHaveText(dizengoff.address);
        // Only the wrong code counts as a try.
        const { count } = await db.from("tenant_submissions").select("id", { count: "exact", head: true }).eq("token", `phone:${TOKEN}`);
        expect(count).toBe(1);

        // Li resets it on the apartment card.
        const office = await browser.newContext({ viewport: { width: 1280, height: 800 } });
        const card = await office.newPage();
        await signInAs(card, "li");
        await card.goto(`/properties/${dizengoff.id}`);
        const reset = card.getByRole("button", { name: `איפוס קוד ל${SEED_TENANTS.dana.name}` });
        await expect(async () => {
          await reset.click();
          await expect(card.getByRole("dialog")).toBeVisible({ timeout: 1_000 });
        }).toPass({ timeout: 15_000 });
        await card.getByRole("button", { name: "כן, לאפס את הקוד" }).click();
        await expect(reset).toHaveCount(0);
        await office.close();

        // The open visits are out, and the next entry chooses a new code.
        await page.reload();
        await expect(phoneField(page)).toBeVisible();
        await page.context().addCookies(oldVisit);
        await typePhone(page);
        await expect(page.getByLabel("קוד חדש")).toBeVisible();
      } finally {
        await clearCode();
        await clearTries();
      }
    });
  });

  test("the match holds only while that phone is the tenant's: the form is refused after it changes", async ({ page }) => {
    const db = serviceClient();
    const description = `בדיקת טלפון ${randomUUID()}`;
    await withLock(LOCK, async () => {
      try {
        await openTenantLink(page);
        await fillForm(page, description);
        await db.from("lease_tenants").update({ phone: null }).eq("id", SEED_TENANTS.dana.id);
        await openFault(page).getByRole("button", { name: "שליחה" }).click();
        await expect(openFault(page).getByRole("alert")).toHaveText("צריך להיכנס שוב עם הטלפון והקוד. רעננו את הדף");
        const { data } = await db.from("tickets").select("id").eq("description", description);
        expect(data).toHaveLength(0);
        await page.reload();
        await expect(phoneField(page)).toBeVisible();
      } finally {
        await db.from("lease_tenants").update({ phone: SEED_TENANTS.dana.phone }).eq("id", SEED_TENANTS.dana.id);
        await clearTries();
      }
    });
  });

  test("after 10 wrong tries in an hour even the right phone waits", async ({ page }) => {
    await withLock(LOCK, async () => {
      await clearTries();
      try {
        const { error } = await serviceClient()
          .from("tenant_submissions")
          .insert(Array.from({ length: 10 }, () => ({ token: `phone:${TOKEN}` })));
        expect(error).toBeNull();
        await page.goto(`/t/${TOKEN}`);
        await phoneField(page).fill(SEED_TENANTS.dana.phone);
        await next(page).click();
        await expect(page.getByRole("main").getByRole("alert")).toHaveText("יותר מדי ניסיונות. נסו שוב בעוד שעה או התקשרו לטל ולי");
        await expect(page.getByText(dizengoff.address)).toHaveCount(0);
      } finally {
        await clearTries();
      }
    });
  });
});

test.describe("submitting (mobile only, one at a time)", () => {
  test.describe.configure({ mode: "serial" });
  test.skip(({ isMobile }) => !isMobile, "Mutating tenant-link tests run on one project so they never race");
  // They need dana's phone and the seed token as they are, and other tests change both.
  let release: (() => void) | undefined;
  const lock = async () => void (release = await acquireLock(LOCK));
  test.afterEach(() => {
    release?.();
    release = undefined;
  });

  test("a submission with one photo opens a new fault from the tenant", async ({ page }) => {
    await lock();
    const db = serviceClient();
    const description = `נזילה בדיקה ${randomUUID()}`;
    const startedAt = new Date().toISOString();
    try {
      await openTenantLink(page);
      await fillForm(page, description);
      await openFault(page).getByLabel("תמונות (עד 5)").setInputFiles(PHOTO);
      await openFault(page).getByRole("button", { name: "שליחה" }).click();
      await expect(openFault(page).getByRole("status")).toHaveText(SENT);
      // Seen without scrolling, next to the button that was just pressed.
      await expect(openFault(page).getByRole("status")).toBeInViewport({ ratio: 1 });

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
    await lock();
    const db = serviceClient();
    const description = `בדיקת הגבלה ${randomUUID()}`;
    const { data: rows, error } = await db
      .from("tenant_submissions")
      .insert(Array.from({ length: 5 }, () => ({ token: TOKEN })))
      .select("id");
    if (error) throw new Error(error.message);
    try {
      await openTenantLink(page);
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
        await openTenantLink(page, fresh);
        await expect(page.getByRole("heading", { level: 1 })).toHaveText(dizengoff.address);
      } finally {
        const { error } = await db.from("leases").update({ token: TOKEN }).eq("id", leaseId);
        if (error) throw new Error(`restoring the seed token failed: ${error.message}`);
      }
    });
  });
});

test("a tenant with no phone: the apartment card takes the number, and then the link opens with it", async ({ page, isMobile }) => {
  test.skip(!isMobile, "It changes the seed tenant's phone, so it runs on one project");
  const db = serviceClient();
  await withLock(LOCK, async () => {
    try {
      await db.from("lease_tenants").update({ phone: null }).eq("id", SEED_TENANTS.dana.id);
      await signInAs(page, "li");
      await page.goto(`/properties/${dizengoff.id}`);
      const field = page.getByLabel(`טלפון של ${SEED_TENANTS.dana.name}`);
      await field.fill("050-12");
      await page.getByRole("button", { name: "שמירת הטלפון" }).click();
      await expect(page.getByText("מספר הטלפון לא נראה תקין. בדקו אותו ונסו שוב.")).toBeVisible();
      await field.fill("054-9998877");
      await page.getByRole("button", { name: "שמירת הטלפון" }).click();
      await expect(field).toHaveCount(0);
      await expect(page.getByRole("region", { name: "דיירים" })).toContainText("054-9998877");
      await openTenantLink(page, TOKEN, "054-9998877");
      await expect(page.getByRole("heading", { level: 1 })).toHaveText(dizengoff.address);
    } finally {
      await db.from("lease_tenants").update({ phone: SEED_TENANTS.dana.phone }).eq("id", SEED_TENANTS.dana.id);
    }
  });
});
