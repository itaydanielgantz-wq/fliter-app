import { dayText } from "@/lib/dates";
import path from "node:path";
import { randomBytes } from "node:crypto";
import { expect, test, type Page } from "@playwright/test";
import { MOCK_CONTRACT_FIELDS } from "../lib/ai/mock-data";
import { addDays, todayInIsrael } from "../lib/leases/reminders";
import { PRIVATE_BUCKET, SEED_LEASES, SEED_PROPERTIES, SEED_USERS } from "../tests/fixtures/seed";
import { serviceClient, signedInClient } from "../tests/db/env";
import { openTenantLink } from "./helpers/tenant";
import { signInAs } from "./helpers/auth";
import { BIALIK_LEASE_LOCK, ROW_COUNTS_LOCK, withLock } from "./helpers/lock";

// End of contract (Task 10). Runs with AI_MOCK=1: the mock "reads" contract.pdf as MOCK_CONTRACT_FIELDS
// (option fields not found) and fails on contract-fail.pdf. Li works on desktop.
test.skip(({ isMobile }) => isMobile, "Li ends and renews contracts on desktop (mobile project skipped)");

const CONTRACT = path.join(__dirname, "fixtures", "contract.pdf");
const CONTRACT_FAIL = path.join(__dirname, "fixtures", "contract-fail.pdf");
const PHOTO = path.join(__dirname, "fixtures", "photo.jpg");
const ENDED = "הקישור כבר לא פעיל, דברו עם טל ולי";

const bialik = SEED_PROPERTIES.bialik;
const bialikLease = SEED_LEASES.bialikActive;
const LEASE_COLUMNS = "start_date, end_date, rent, option_months, option_notice_date, status, token";

const field = (page: Page, key: string) => page.locator(`[data-field="${key}"]`);

test.beforeEach(async ({ page }) => {
  await signInAs(page, "li");
});

async function countRows(table: string, column: string, value: string): Promise<number> {
  const { count, error } = await serviceClient().from(table).select("*", { count: "exact", head: true }).eq(column, value);
  if (error) throw new Error(`count ${table}: ${error.message}`);
  return count ?? 0;
}

async function openRenewal(page: Page) {
  await page.goto(`/properties/${bialik.id}`);
  await page.getByRole("link", { name: "סיום חוזה / חידוש" }).click();
  await expect(page).toHaveURL(new RegExp(`/properties/${bialik.id}/end`));
  await expect(page.getByRole("heading", { level: 1 })).toContainText("סיום חוזה / חידוש");
  await page.getByRole("link", { name: "ממשיכים" }).click();
  await expect(page).toHaveURL(/path=continue/);
}

test("renewal: approving new dates updates the lease, the end90 reminder goes away, the token stays", async ({ page }) => {
  test.setTimeout(120_000);
  // It adds a lease_documents row (new-contract.spec counts those): bialik's lock first, then the row-counts lock.
  await withLock(BIALIK_LEASE_LOCK, () => withLock(ROW_COUNTS_LOCK, async () => {
    const svc = serviceClient();
    const { data: before, error } = await svc.from("leases").select(LEASE_COLUMNS).eq("id", bialikLease.id).single();
    if (error || !before) throw new Error(`reading bialik's lease: ${error?.message}`);
    const { data: docsBefore } = await svc.from("lease_documents").select("id").eq("lease_id", bialikLease.id);
    const docIdsBefore = new Set((docsBefore ?? []).map((d) => d.id as string));
    const ticketsBefore = await countRows("tickets", "property_id", bialik.id);
    const newEnd = addDays(todayInIsrael(), 730); // about two years out
    try {
      // Li had marked the renewal signed; saving the new dates clears it for the next period.
      await svc.from("leases").update({ renewal_status: "signed" }).eq("id", bialikLease.id);
      await page.goto(`/properties/${bialik.id}`);
      await expect(page.getByRole("region", { name: "תזכורות" })).toContainText("החוזה מסתיים");

      await openRenewal(page);
      await page.getByLabel("קובץ הנספח או החוזה החדש").setInputFiles(CONTRACT);
      await page.getByRole("button", { name: "העלאה וקריאה" }).click();

      const review = page.getByRole("region", { name: "בדיקת החידוש" });
      await expect(review).toBeVisible({ timeout: 30_000 });
      // Prefilled from the extraction, with the current value beside each field.
      await expect(review.getByLabel("תחילת החוזה")).toHaveValue(dayText(MOCK_CONTRACT_FIELDS.startDate!));
      await expect(review.getByLabel("סיום החוזה")).toHaveValue(dayText(MOCK_CONTRACT_FIELDS.endDate!));
      await expect(review.getByLabel("שכר דירה חודשי")).toHaveValue(String(MOCK_CONTRACT_FIELDS.rent));
      await expect(field(page, "rent")).toContainText("כרגע:");
      await expect(field(page, "rent")).toContainText("5,800");
      // The mock found no option clause: empty and marked "לא נמצא".
      for (const key of ["optionMonths", "optionNoticeDate"]) {
        await expect(field(page, key)).toHaveClass(/field-missing/);
        await expect(field(page, key)).toContainText("לא נמצא");
      }
      await expect(review.getByLabel("אופציה (חודשים)")).toHaveValue("");

      // Nothing is saved before approval.
      const { data: mid } = await svc.from("leases").select(LEASE_COLUMNS).eq("id", bialikLease.id).single();
      expect(mid).toEqual(before);

      await review.getByLabel("סיום החוזה").fill(dayText(newEnd));
      await review.getByRole("button", { name: "אשר ושמור" }).click();

      await expect(page).toHaveURL(new RegExp(`/properties/${bialik.id}\\?renewed=1$`), { timeout: 15_000 });
      await expect(page.getByRole("status").filter({ hasText: "החוזה חודש" })).toBeVisible();
      const reminders = page.getByRole("region", { name: "תזכורות" });
      await expect(reminders).not.toContainText("החוזה מסתיים");
      await expect(page.getByTestId("tenant-link")).toContainText(`/t/${before.token as string}`);
      await expect(page.getByRole("region", { name: "מסמכים" })).toContainText("נספח");

      const { data: after } = await svc.from("leases").select(LEASE_COLUMNS).eq("id", bialikLease.id).single();
      expect(after!.end_date).toBe(newEnd);
      expect(after!.start_date).toBe(MOCK_CONTRACT_FIELDS.startDate);
      expect(Number(after!.rent)).toBe(MOCK_CONTRACT_FIELDS.rent);
      // Empty fields keep the current values.
      expect(after!.option_months).toBe(before.option_months);
      expect(after!.option_notice_date).toBe(before.option_notice_date);
      expect(after!.token).toBe(before.token);
      expect(after!.status).toBe("active");
      const { data: renewalAfter } = await svc.from("leases").select("renewal_status").eq("id", bialikLease.id).single();
      expect(renewalAfter!.renewal_status).toBeNull();

      const { data: docsAfter } = await svc.from("lease_documents").select("id, kind, path").eq("lease_id", bialikLease.id);
      const added = (docsAfter ?? []).filter((d) => !docIdsBefore.has(d.id as string));
      expect(added).toHaveLength(1);
      expect(added[0].kind).toBe("addendum");
      expect(added[0].path).toMatch(/^contracts\/[0-9a-f-]{36}\.pdf$/);
      expect((docsAfter ?? []).length).toBe(docIdsBefore.size + 1); // the old documents are kept
      expect(await countRows("tickets", "property_id", bialik.id)).toBe(ticketsBefore);
    } finally {
      const { error: restoreError } = await svc
        .from("leases")
        .update({
          start_date: before.start_date,
          end_date: before.end_date,
          rent: before.rent,
          option_months: before.option_months,
          option_notice_date: before.option_notice_date,
          status: before.status,
          token: before.token,
          renewal_status: null,
          renewal_status_at: null,
        })
        .eq("id", bialikLease.id);
      if (restoreError) throw new Error(`restoring bialik's lease failed: ${restoreError.message}`);
      const { data: docs } = await svc.from("lease_documents").select("id, path").eq("lease_id", bialikLease.id);
      const added = (docs ?? []).filter((d) => !docIdsBefore.has(d.id as string));
      if (added.length) {
        await svc.storage.from(PRIVATE_BUCKET).remove(added.map((d) => d.path as string));
        await svc.from("lease_documents").delete().in("id", added.map((d) => d.id as string));
      }
    }
  }));
});

test("renewal: an unreadable file leaves the fields empty, and ביטול deletes the upload and saves nothing", async ({ page }) => {
  test.setTimeout(120_000);
  await withLock(BIALIK_LEASE_LOCK, async () => {
    const svc = serviceClient();
    const { data: before } = await svc.from("leases").select(LEASE_COLUMNS).eq("id", bialikLease.id).single();
    const docsBefore = await countRows("lease_documents", "lease_id", bialikLease.id);
    let uploadedPath: string | null = null;
    try {
      await openRenewal(page);
      await page.getByLabel("קובץ הנספח או החוזה החדש").setInputFiles(CONTRACT_FAIL);
      await page.getByRole("button", { name: "העלאה וקריאה" }).click();

      const review = page.getByRole("region", { name: "בדיקת החידוש" });
      await expect(review).toBeVisible({ timeout: 30_000 });
      await expect(review).toContainText("לא הצלחתי לקרוא, מלאו ידנית");
      for (const label of ["תחילת החוזה", "סיום החוזה", "שכר דירה חודשי", "אופציה (חודשים)", "מועד הודעה על אופציה"]) {
        await expect(review.getByLabel(label)).toHaveValue("");
      }
      uploadedPath = await review.getAttribute("data-path");
      expect(uploadedPath).toMatch(/^contracts\/[0-9a-f-]{36}\.pdf$/);
      const { error: existsError } = await svc.storage.from(PRIVATE_BUCKET).download(uploadedPath!);
      expect(existsError).toBeNull();

      await review.getByRole("button", { name: "ביטול" }).click();
      await expect(review).toHaveCount(0);
      await expect
        .poll(async () => (await svc.storage.from(PRIVATE_BUCKET).download(uploadedPath!)).error !== null)
        .toBe(true);

      const { data: after } = await svc.from("leases").select(LEASE_COLUMNS).eq("id", bialikLease.id).single();
      expect(after).toEqual(before);
      expect(await countRows("lease_documents", "lease_id", bialikLease.id)).toBe(docsBefore);
    } finally {
      if (uploadedPath) await svc.storage.from(PRIVATE_BUCKET).remove([uploadedPath]);
    }
  });
});

test("leaving: the checklist gates סיים חוזה; after it the tenant link stops and the apartment is פנויה", async ({ page }) => {
  test.setTimeout(120_000);
  // It adds and removes properties, leases, tenants and guarantees: new-contract.spec counts those.
  await withLock(ROW_COUNTS_LOCK, async () => {
    const svc = serviceClient();
    const run = randomBytes(4).toString("hex");
    const address = `רחוב העזיבה ${run}`;
    const token = randomBytes(24).toString("hex");
    const today = todayInIsrael();

    const { data: property, error: pErr } = await svc
      .from("properties")
      .insert({ address, city: "חולון", unit: "4", status: "occupied" })
      .select("id")
      .single();
    if (pErr || !property) throw new Error(`creating the property: ${pErr?.message}`);
    const propertyId = property.id as string;
    let leaseId: string | null = null;
    try {
      const { data: lease, error: lErr } = await svc
        .from("leases")
        .insert({
          property_id: propertyId,
          start_date: addDays(today, -340),
          end_date: addDays(today, 25),
          rent: 4100,
          status: "active",
          token,
        })
        .select("id")
        .single();
      if (lErr || !lease) throw new Error(`creating the lease: ${lErr?.message}`);
      leaseId = lease.id as string;
      await svc.from("lease_tenants").insert({ lease_id: leaseId, name: "דייר עוזב", phone: "050-1112233" });
      const { data: guarantee } = await svc
        .from("guarantees")
        .insert({ lease_id: leaseId, kind: "cheque", amount: 12300, notes: "צ׳ק ביטחון", returned: false })
        .select("id")
        .single();
      // A fault that is still open, with a visit tomorrow, and a closed one that must not be counted.
      const { data: fault } = await svc
        .from("tickets")
        .insert({
          property_id: propertyId, lease_id: leaseId, category: "מזגן", description: "מטפטף", status: "scheduled",
          opened_by: "staff", scheduled_at: `${addDays(today, 1)}T12:00:00Z`,
        })
        .select("id")
        .single();
      await svc.from("tickets").insert({ property_id: propertyId, lease_id: leaseId, category: "חשמל", status: "closed", opened_by: "staff" });
      // Still open although its visit has passed: listed, but not as a visit to come.
      await svc.from("tickets").insert({
        property_id: propertyId, lease_id: leaseId, category: "אינסטלציה", status: "scheduled", opened_by: "staff",
        scheduled_at: `${addDays(today, -7)}T12:00:00Z`,
      });

      // The link works while the lease is active.
      await openTenantLink(page, token, "050-1112233");
      await expect(page.getByText(address)).toBeVisible();

      await page.goto(`/properties/${propertyId}`);
      await page.getByRole("link", { name: "סיום חוזה / חידוש" }).click();
      await page.getByRole("link", { name: "עוזבים" }).click();
      await expect(page).toHaveURL(/path=leave/);

      const checklist = page.getByRole("region", { name: "רשימת עזיבה" });
      const finish = checklist.getByRole("button", { name: "סיים חוזה" });
      await expect(finish).toBeDisabled();
      // The open fault and its visit are on the list, with a link; the closed one is not.
      const faults = checklist.getByRole("group", { name: "4. תקלות פתוחות" });
      await expect(faults).toContainText("נשארו 2 תקלות פתוחות בדירה, ונקבע ביקור של איש מקצוע.");
      await expect(faults.getByRole("link")).toHaveCount(2);
      await expect(faults.getByRole("listitem").filter({ hasText: "אינסטלציה" })).toContainText("מועד ההגעה עבר");
      await expect(faults.getByRole("link", { name: /מזגן/ })).toHaveAttribute("href", `/tickets/${fault!.id}`);
      await expect(faults).toContainText("בשעה");
      // No move-out photos yet: a warning, but not blocking.
      await expect(checklist).toContainText("תמונות עזיבה: 0");
      await expect(checklist).toContainText("עדיין אין תמונות עזיבה");

      await checklist.getByLabel("צילום או בחירת תמונות").setInputFiles(PHOTO);
      await checklist.getByRole("button", { name: "העלאת התמונות" }).click();
      await expect(checklist).toContainText("תמונות עזיבה: 1", { timeout: 15_000 });
      await expect(checklist).not.toContainText("עדיין אין תמונות עזיבה");
      const { data: photos } = await svc.from("property_photos").select("kind").eq("property_id", propertyId);
      expect((photos ?? []).map((p) => p.kind)).toEqual(["moveout"]);

      await checklist.getByLabel("תשלומים נסגרו").check();
      await expect(finish).toBeDisabled(); // the guarantee is not returned yet

      const returned = checklist.getByRole("checkbox", { name: /הוחזרה/ });
      await expect(returned).toHaveCount(1);
      await returned.check();
      await expect
        .poll(async () => (await svc.from("guarantees").select("returned").eq("id", guarantee!.id).single()).data?.returned)
        .toBe(true);
      await expect(finish).toBeEnabled();

      // Unchecking "תשלומים נסגרו" disables it again.
      await checklist.getByLabel("תשלומים נסגרו").uncheck();
      await expect(finish).toBeDisabled();
      await checklist.getByLabel("תשלומים נסגרו").check();

      await finish.click();
      // Ending a lease can't be undone: a dialog says what happens, and only its button ends it.
      const confirm = page.getByRole("dialog", { name: "לסיים את החוזה?" });
      await expect(confirm).toContainText("אי אפשר לבטל את זה");
      await expect(confirm).toContainText("נשארו 2 תקלות פתוחות בדירה, ונקבע ביקור של איש מקצוע.");
      await confirm.getByRole("button", { name: "כן, לסיים את החוזה" }).click();
      await expect(page).toHaveURL(new RegExp(`/properties/${propertyId}\\?ended=1$`), { timeout: 15_000 });
      await expect(page.getByRole("status").filter({ hasText: "החוזה הסתיים" })).toBeVisible();
      await expect(page.locator(".status-row").getByText("פנויה", { exact: true })).toBeVisible();

      const { data: leaseAfter } = await svc.from("leases").select("status, token").eq("id", leaseId).single();
      expect(leaseAfter).toEqual({ status: "ended", token });
      const { data: propertyAfter } = await svc.from("properties").select("status").eq("id", propertyId).single();
      expect(propertyAfter!.status).toBe("vacant");

      await page.goto(`/t/${token}`);
      await expect(page.getByText(ENDED)).toBeVisible();
      await expect(page.getByText(address)).toHaveCount(0);

      await page.goto("/properties");
      const row = page.getByRole("table").getByRole("row").filter({ hasText: address });
      await expect(row.getByText("פנויה", { exact: true })).toBeVisible();
    } finally {
      const { data: photos } = await svc.from("property_photos").select("path").eq("property_id", propertyId);
      if (photos?.length) await svc.storage.from(PRIVATE_BUCKET).remove(photos.map((p) => p.path as string));
      await svc.from("tickets").delete().eq("property_id", propertyId);
      if (leaseId) await svc.from("leases").delete().eq("id", leaseId); // tenants and guarantees cascade
      await svc.from("properties").delete().eq("id", propertyId); // photos rows cascade
    }
  });
});

test("סיים חוזה is refused on the server while a guarantee is not returned", async () => {
  // It adds and removes properties, leases, tenants and guarantees: new-contract.spec counts those.
  await withLock(ROW_COUNTS_LOCK, async () => {
    // The button is disabled in the browser; this checks the RPC guard itself, signed in as Li.
    const svc = serviceClient();
    const { data: property } = await svc
      .from("properties")
      .insert({ address: `רחוב השמירה ${randomBytes(4).toString("hex")}`, city: "חולון", status: "occupied" })
      .select("id")
      .single();
    const propertyId = property!.id as string;
    const { data: lease } = await svc.from("leases").insert({ property_id: propertyId, status: "active" }).select("id").single();
    const leaseId = lease!.id as string;
    try {
      await svc.from("guarantees").insert({ lease_id: leaseId, kind: "deposit", amount: 5000, returned: false });
      const li = await signedInClient(SEED_USERS.li.email, SEED_USERS.li.password);
      const { error } = await li.rpc("end_lease", { p_lease_id: leaseId });
      expect(error?.message).toMatch(/guarantees not returned/);
      const { data: still } = await svc.from("leases").select("status").eq("id", leaseId).single();
      expect(still!.status).toBe("active");
    } finally {
      await svc.from("leases").delete().eq("id", leaseId);
      await svc.from("properties").delete().eq("id", propertyId);
    }
  });
});
