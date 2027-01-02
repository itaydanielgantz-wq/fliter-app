import path from "node:path";
import { randomUUID } from "node:crypto";
import { expect, test, type Page } from "@playwright/test";
import { PRIVATE_BUCKET, SEED_LEASES, SEED_OWNERS, SEED_PROPERTIES, SEED_TENANTS, SEED_VENDORS } from "../tests/fixtures/seed";
import { serviceClient } from "../tests/db/env";
import { toWaNumber } from "../lib/whatsapp/link";
import { openTenantLink } from "./helpers/tenant";
import { signInAs } from "./helpers/auth";
import { withLock } from "./helpers/lock";
import { expectApartment, pickApartment } from "./helpers/apartment";

// A fault from the tenant's report to close (Task 9). The flow runs on the dizengoff (bedek) apartment's
// current lease, so it takes the same cross-worker lock as tenant.spec: that spec checks that the dizengoff
// tenant page shows no closed fault, and this one closes one there for a moment.

const PHOTO = path.join(__dirname, "fixtures", "photo.jpg");
const LOCK = "dizengoff-token";
const dizengoff = SEED_PROPERTIES.dizengoff;
const dana = SEED_TENANTS.dana;
const yossi = SEED_VENDORS.yossi;
const owner = SEED_OWNERS.cohen;

const region = (page: Page, name: string) => page.getByRole("region", { name });

/** wa.me links open in a new tab: answer them locally so nothing leaves the machine. */
async function stubWhatsApp(page: Page) {
  await page.context().route(/https:\/\/(api\.)?wa\.me\/.*/, (route) =>
    route.fulfill({ status: 200, contentType: "text/html", body: "<html><body>wa</body></html>" }),
  );
}

/** Clicks a wa.me link and closes the tab it opens. */
async function openWhatsApp(page: Page, link: ReturnType<Page["getByRole"]>) {
  const popup = page.waitForEvent("popup");
  await link.click();
  await (await popup).close();
}

function decodeWa(href: string): { number: string; text: string } {
  const url = new URL(href);
  return { number: url.pathname.replace(/^\//, ""), text: url.searchParams.get("text") ?? "" };
}

async function deleteTicket(id: string) {
  const db = serviceClient();
  const { data: photos } = await db.from("ticket_photos").select("path").eq("ticket_id", id);
  if (photos?.length) await db.storage.from(PRIVATE_BUCKET).remove(photos.map((p) => p.path as string));
  await db.from("tickets").delete().eq("id", id); // photos and events cascade
}

test.beforeEach(async ({ page, isMobile }) => {
  await signInAs(page, isMobile ? "tal" : "li");
  await stubWhatsApp(page);
});

test.describe("desktop (Li)", () => {
  test.skip(({ isMobile }) => isMobile, "Li handles faults at desktop size");
  test.describe.configure({ mode: "serial" });

  test("a tenant fault on the bedek apartment, from vendor to close", async ({ page }) => {
    test.setTimeout(100_000);
    const db = serviceClient();
    const description = `נזילה בדיקה ${randomUUID()}`;
    const { data: created, error } = await db
      .from("tickets")
      .insert({
        property_id: dizengoff.id,
        lease_id: SEED_LEASES.dizengoffActive.id,
        category: "מים ואינסטלציה",
        description,
        status: "new",
        opened_by: "tenant",
      })
      .select("id")
      .single();
    if (error) throw new Error(error.message);
    const id = created.id as string;
    await db.from("ticket_events").insert({ ticket_id: id, kind: "opened", text: "נפתחה על ידי הדייר", by_user: null });

    await withLock(LOCK, async () => {
      try {
        // The list shows it as new, open 0 days, and links to the ticket page.
        await page.goto("/tickets");
        const row = page.getByRole("table").getByRole("row").filter({ hasText: description });
        await expect(row.getByText("חדשה")).toBeVisible();
        await expect(row).toContainText("פתוחה 0 ימים");
        await expect(row).toContainText("דייר");
        await row.getByRole("link", { name: "פתח תקלה" }).click();
        await expect(page).toHaveURL(new RegExp(`/tickets/${id}$`));

        // 1. Bedek banner with the contractor and a WhatsApp link to them.
        const bedek = page.getByRole("note", { name: "תקופת בדק" });
        await expect(bedek).toContainText(dizengoff.bedekContractorName);
        const contractorLink = bedek.getByRole("link", { name: /שלח בוואטסאפ לקבלן/ });
        expect(decodeWa((await contractorLink.getAttribute("href"))!).number).toBe(toWaNumber(dizengoff.bedekContractorPhone));

        // 3. The tenant's description.
        await expect(region(page, "תיאור התקלה")).toContainText(description);

        // 5. Vendor: trade first, then the vendor, then the WhatsApp message.
        const vendor = region(page, "שליחה לספק");
        await vendor.getByLabel("תחום").selectOption(yossi.trades[0]);
        await vendor.getByLabel("ספק", { exact: true }).selectOption({ label: yossi.name });
        const vendorLink = vendor.getByRole("link", { name: `שלח בוואטסאפ ל${yossi.name}` });
        const vendorHref = (await vendorLink.getAttribute("href"))!;
        expect(vendorHref).toContain("wa.me/972");
        const wa = decodeWa(vendorHref);
        expect(wa.number).toBe(toWaNumber(yossi.phone));
        expect(wa.text).toContain(dana.name);
        expect(wa.text).toContain(dana.phone);
        expect(wa.text).toContain(description);
        await openWhatsApp(page, vendorLink);
        await expect(page.locator("header").getByText("אצל ספק")).toBeVisible();

        // 6. Estimated cost above the limit: the fault waits for the owner until the approval is recorded.
        const cost = region(page, "הערכת עלות");
        await cost.getByLabel("הערכת עלות (₪)").fill("800");
        await cost.getByRole("button", { name: "שמירת העלות" }).click();
        await expect(cost.getByText(/מעל סף האישור/)).toBeVisible();
        const header = page.locator("main header");
        await expect(header.getByText("ממתין לאישור בעלים")).toBeVisible();
        // The tenant is not told about the owner's approval.
        const tenantPage = await page.context().newPage();
        await openTenantLink(tenantPage);
        const tenantRow = tenantPage.getByRole("listitem").filter({ hasText: description });
        await expect(tenantRow.getByText("בטיפול")).toBeVisible();
        await expect(tenantPage.getByText("אישור בעלים")).toHaveCount(0);
        await tenantPage.close();
        const ownerLink = cost.getByRole("link", { name: `שלח בוואטסאפ ל${owner.name}` });
        expect(decodeWa((await ownerLink.getAttribute("href"))!).number).toBe(toWaNumber(owner.phone));
        await openWhatsApp(page, ownerLink);
        await cost.getByLabel("הערה").fill("אישר בטלפון");
        await cost.getByRole("button", { name: "בעל הדירה אישר" }).click();
        await expect(cost.getByText(/בעל הדירה אישר ב/)).toBeVisible();
        await expect(header.getByText("אצל ספק")).toBeVisible();
        // A higher cost than the one he approved waits for him again.
        await cost.getByLabel("הערכת עלות (₪)").fill("950");
        await cost.getByRole("button", { name: "שמירת העלות" }).click();
        await expect(header.getByText("ממתין לאישור בעלים")).toBeVisible();
        await cost.getByLabel("הערה").fill("אישר גם 950");
        await cost.getByRole("button", { name: "בעל הדירה אישר" }).click();
        await expect(header.getByText("אצל ספק")).toBeVisible();

        // 7. Arrival time, then the message to the tenant.
        const arrival = region(page, "מועד הגעה");
        await arrival.getByLabel("תאריך ההגעה").fill("15/01/2030");
        await arrival.getByLabel("שעת ההגעה").fill("10:30");
        await arrival.getByRole("button", { name: "שמירת המועד" }).click();
        await expect(page.locator("header").getByText("נקבע מועד")).toBeVisible();
        const tenantLink = arrival.getByRole("link", { name: `שלח בוואטסאפ ל${dana.name}` });
        const tenantWa = decodeWa((await tenantLink.getAttribute("href"))!);
        expect(tenantWa.number).toBe(toWaNumber(dana.phone));
        expect(tenantWa.text).toContain("15/01/2030, בשעה 10:30");
        expect(tenantWa.text).toContain(yossi.name);
        await openWhatsApp(page, tenantLink);

        // 8. Close: vendor cost 450, charge 550, and yossi's usual 10% commission: profit 145.
        const close = region(page, "סגירת התקלה");
        await close.getByLabel("עלות הספק (₪)").fill("450");
        await close.getByLabel("מי משלם").selectOption({ label: "בעל הדירה" });
        await close.getByLabel("חיוב בעל הדירה (₪)").fill("550");
        await expect(close.getByLabel("עמלה מהספק (₪)")).toHaveValue("45");
        await expect(close.getByText("רווח: 145 ₪")).toBeVisible();
        await close.getByRole("button", { name: "סגירת התקלה" }).click();
        await expect(page.locator("header").getByText("סגורה")).toBeVisible();
        await expect(close.getByText("רווח: 145 ₪")).toBeVisible();

        // The database: closed, with the amounts, and 6 or more events.
        const { data: t } = await db
          .from("tickets")
          .select("status, vendor_id, estimated_cost, owner_approved_at, owner_approval_note, scheduled_at, vendor_cost, owner_charge, commission, payer, closed_at")
          .eq("id", id)
          .single();
        expect(t).toMatchObject({
          status: "closed",
          vendor_id: yossi.id,
          owner_approval_note: "אישר גם 950",
          payer: "owner",
        });
        expect(Number(t!.estimated_cost)).toBe(950);
        expect(Number(t!.commission)).toBe(45);
        expect(Number(t!.vendor_cost)).toBe(450);
        expect(Number(t!.owner_charge)).toBe(550);
        expect(t!.owner_approved_at).not.toBeNull();
        expect(t!.closed_at).not.toBeNull();
        expect(new Date(t!.scheduled_at as string).toISOString()).toBe("2030-01-15T08:30:00.000Z"); // 10:30 in Israel (UTC+2)
        const { count } = await db.from("ticket_events").select("id", { count: "exact", head: true }).eq("ticket_id", id);
        expect(count).toBeGreaterThanOrEqual(6);

        // The timeline on the page shows who did what.
        const timeline = region(page, "ציר זמן");
        await expect(timeline).toContainText(`נפתחה הודעה בוואטסאפ לספק ${yossi.name}`);
        await expect(timeline).toContainText("נפתחה הודעה בוואטסאפ לבעל הדירה");
        await expect(timeline).toContainText("נפתחה הודעה בוואטסאפ לדייר");
        await expect(timeline).not.toContainText("נשלחה הודעה");
        await expect(timeline).toContainText("לי");

        // It is in the apartment's fault history, closed.
        await page.goto(`/properties/${dizengoff.id}`);
        const history = region(page, "היסטוריית תקלות").getByRole("row").filter({ hasText: description });
        await expect(history.getByText("סגורה")).toBeVisible();
      } finally {
        await deleteTicket(id);
      }
    });
  });

  test("closing above what the owner approved asks first, and the timeline says so", async ({ page }) => {
    test.setTimeout(60_000);
    const db = serviceClient();
    const { data: created, error } = await db
      .from("tickets")
      .insert({
        property_id: SEED_PROPERTIES.bialik.id,
        lease_id: SEED_LEASES.bialikActive.id,
        category: "אחר",
        description: `סגירה בלי אישור ${randomUUID()}`,
        status: "awaiting_owner",
        estimated_cost: 900,
        opened_by: "staff",
      })
      .select("id")
      .single();
    if (error) throw new Error(error.message);
    const id = created.id as string;
    const status = async () => (await db.from("tickets").select("status").eq("id", id).single()).data?.status;
    try {
      await page.goto(`/tickets/${id}`);
      const close = region(page, "סגירת התקלה");
      await close.getByLabel("עלות הספק (₪)").fill("900");
      await close.getByLabel("מי משלם").selectOption({ label: "בעל הדירה" });
      await close.getByRole("button", { name: "סגירת התקלה" }).click();
      const dialog = page.getByRole("dialog", { name: "לסגור בלי אישור בעל הדירה?" });
      await expect(dialog).toContainText("בעל הדירה עוד לא אישר. הוא משלם 900 ₪");

      // The same question when the owner pays the vendor directly and the charge is written as 0.
      await dialog.getByRole("button", { name: "ביטול" }).click();
      await close.getByLabel("חיוב בעל הדירה (₪)").fill("0");
      await close.getByLabel("עמלה מהספק (₪)").fill("90");
      await expect(close.getByText("רווח: 90 ₪")).toBeVisible(); // the vendor's commission, not a loss of the cost
      await close.getByRole("button", { name: "סגירת התקלה" }).click();
      await expect(dialog).toContainText("הוא משלם 900 ₪");

      // "ביטול" closes nothing and keeps what was typed.
      await dialog.getByRole("button", { name: "ביטול" }).click();
      await expect(dialog).toBeHidden();
      expect(await status()).toBe("awaiting_owner");
      await expect(close.getByLabel("עלות הספק (₪)")).toHaveValue("900");
      await expect(close.getByLabel("מי משלם")).toHaveValue("owner");

      await close.getByRole("button", { name: "סגירת התקלה" }).click();
      await dialog.getByRole("button", { name: "כן, לסגור בלי אישור" }).click();
      await expect(page.locator("header").getByText("סגורה")).toBeVisible();
      expect(await status()).toBe("closed");
      await expect(region(page, "ציר זמן")).toContainText("נסגרה בלי אישור בעל הדירה על 900 ₪");
      await expect(region(page, "סגירת התקלה").getByText("רווח: 90 ₪")).toBeVisible();
    } finally {
      await deleteTicket(id);
    }
  });

  test("closing is refused on the server when the page did not know the owner's approval was missing", async ({ page }) => {
    const db = serviceClient();
    const { data: created, error } = await db
      .from("tickets")
      .insert({
        property_id: SEED_PROPERTIES.bialik.id,
        lease_id: SEED_LEASES.bialikActive.id,
        category: "אחר",
        description: `אישור שבוטל ${randomUUID()}`,
        status: "new",
        estimated_cost: 900,
        owner_approved_at: new Date().toISOString(),
        opened_by: "staff",
      })
      .select("id")
      .single();
    if (error) throw new Error(error.message);
    const id = created.id as string;
    try {
      await page.goto(`/tickets/${id}`);
      const close = region(page, "סגירת התקלה");
      await close.getByLabel("עלות הספק (₪)").fill("900");
      await close.getByLabel("מי משלם").selectOption({ label: "בעל הדירה" });
      await db.from("tickets").update({ owner_approved_at: null }).eq("id", id); // changed by someone else meanwhile
      await close.getByRole("button", { name: "סגירת התקלה" }).click();
      await expect(close.getByRole("alert")).toContainText("בעל הדירה עוד לא אישר");
      // The form cleared "מי משלם": the message asks for it, and the next press opens the question.
      await expect(close.getByRole("alert")).toContainText("בחרו שוב מי משלם");
      await close.getByLabel("מי משלם").selectOption({ label: "בעל הדירה" });
      await close.getByRole("button", { name: "סגירת התקלה" }).click();
      await expect(page.getByRole("dialog", { name: "לסגור בלי אישור בעל הדירה?" })).toBeVisible();
      expect((await db.from("tickets").select("status").eq("id", id).single()).data?.status).toBe("new");
    } finally {
      await deleteTicket(id);
    }
  });

  test("the list filters by status and apartment", async ({ page }) => {
    await page.goto("/tickets");
    const table = page.getByRole("table");
    // Default: open faults only (the seed's closed one from the ended lease is not there).
    await expect(table.getByRole("row").filter({ hasText: "שקע בסלון לא עובד" })).toBeVisible();
    await expect(table.getByRole("row").filter({ hasText: "תריסים ונגרות" })).toHaveCount(0);

    const filters = page.getByRole("navigation", { name: "סינון תקלות" });
    await filters.getByRole("link", { name: "סגורה", exact: true }).click();
    await expect(page).toHaveURL(/status=closed/);
    await expect(table.getByRole("row").filter({ hasText: "תריסים ונגרות" })).toBeVisible();
    await expect(table.getByRole("row").filter({ hasText: "שקע בסלון לא עובד" })).toHaveCount(0);

    await filters.getByRole("link", { name: "הכל", exact: true }).click();
    await expect(page).toHaveURL(/status=all/);
    await pickApartment(page.getByLabel("דירה", { exact: true }), SEED_PROPERTIES.bialik.id);
    await page.getByRole("button", { name: "סינון" }).click();
    await expect(page).toHaveURL(new RegExp(`status=all&property=${SEED_PROPERTIES.bialik.id}`));
    await expect(table.getByRole("row").filter({ hasText: "שקע בסלון לא עובד" })).toBeVisible();
    await expect(table.getByRole("row").filter({ hasText: "תריסים ונגרות" })).toHaveCount(0);
    await expect(table.getByRole("row").filter({ hasText: "נזילה מתחת לכיור במטבח" })).toHaveCount(0);
  });
});

test.describe("mobile (Tal)", () => {
  test.skip(({ isMobile }) => !isMobile, "Tal opens a fault from his phone");

  test("an empty form gets Hebrew messages, not the browser's bubble", async ({ page }) => {
    await page.goto("/tickets/new");
    const form = page.locator("form").filter({ has: page.getByRole("button", { name: "פתיחת התקלה" }) });
    await expect(form).toHaveAttribute("novalidate", "");
    const submit = page.getByRole("button", { name: "פתיחת התקלה" });
    const alert = (text: string) => page.getByRole("alert").filter({ hasText: text });
    await submit.click();
    await expect(alert("בחרו דירה.")).toBeVisible();
    await pickApartment(page.getByLabel("דירה", { exact: true }), SEED_PROPERTIES.bialik.id);
    await submit.click();
    await expect(alert("בחרו את סוג התקלה.")).toBeVisible();
    await page.getByRole("radio", { name: "אחר" }).check();
    await submit.click();
    await expect(alert("כתבו בקצרה מה קרה.")).toBeVisible();
    await expect(page).toHaveURL(/\/tickets\/new$/);
  });

  test("an error keeps what Tal typed and picked (6 photos is one too many)", async ({ page }) => {
    await page.goto("/tickets/new");
    const description = `לא נשמר ${randomUUID()}`;
    await pickApartment(page.getByLabel("דירה", { exact: true }), SEED_PROPERTIES.bialik.id);
    await page.getByRole("radio", { name: "אחר" }).check();
    await page.getByLabel("מה קרה?").fill(description);
    await page.getByLabel(/תמונות/).setInputFiles(Array.from({ length: 6 }, () => PHOTO));
    await page.getByRole("button", { name: "פתיחת התקלה" }).click();

    await expect(page.getByRole("alert").filter({ hasText: "אפשר לצרף עד 5 תמונות." })).toBeVisible();
    await expect(page).toHaveURL(/\/tickets\/new$/);
    await expect(page.getByLabel("מה קרה?")).toHaveValue(description);
    await expectApartment(page.getByLabel("דירה", { exact: true }), SEED_PROPERTIES.bialik.id);
    await expect(page.getByRole("radio", { name: "אחר" })).toBeChecked();
    expect(await page.getByLabel(/תמונות/).evaluate((el) => (el as HTMLInputElement).files?.length)).toBe(6);
  });

  test("opening a fault for a tenant who called, at 375px", async ({ page }) => {
    const db = serviceClient();
    const description = `תקלה מהטלפון ${randomUUID()}`;
    try {
      await page.goto("/tickets/new");
      await expect(page.getByRole("heading", { name: "תקלה חדשה", level: 1 })).toBeVisible();
      await pickApartment(page.getByLabel("דירה", { exact: true }), SEED_PROPERTIES.bialik.id);
      await page.getByRole("radio", { name: "אחר" }).check();
      await page.getByLabel("מה קרה?").fill(description);
      await page.getByLabel(/תמונות/).setInputFiles(PHOTO);
      const scrollWidth = await page.evaluate(() => document.documentElement.scrollWidth);
      expect(scrollWidth).toBeLessThanOrEqual(375);
      await page.getByRole("button", { name: "פתיחת התקלה" }).click();

      await expect(page).toHaveURL(/\/tickets\/[0-9a-f-]{36}$/);
      await expect(region(page, "תיאור התקלה")).toContainText(description);
      await expect(region(page, "תיאור התקלה").getByRole("img")).toHaveCount(1);

      const { data: t } = await db
        .from("tickets")
        .select("id, property_id, lease_id, category, status, opened_by")
        .eq("description", description)
        .single();
      expect(t).toMatchObject({
        property_id: SEED_PROPERTIES.bialik.id,
        lease_id: SEED_LEASES.bialikActive.id,
        category: "אחר",
        status: "new",
        opened_by: "staff",
      });
      const { data: events } = await db.from("ticket_events").select("kind, by_user").eq("ticket_id", t!.id);
      expect(events).toHaveLength(1);
      expect(events![0].by_user).not.toBeNull();
    } finally {
      const { data } = await db.from("tickets").select("id").eq("description", description);
      for (const { id } of data ?? []) await deleteTicket(id as string);
    }
  });
});
