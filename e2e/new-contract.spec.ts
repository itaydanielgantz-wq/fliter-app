import { readFileSync } from "node:fs";
import { dayText } from "../lib/dates";
import path from "node:path";
import { expect, test, type Page } from "@playwright/test";
import { randomUUID } from "node:crypto";
import { NEW_APARTMENT } from "../lib/contracts/apartment";
import { MOCK_CONTRACT_FIELDS, MOCK_FAIL_ONCE_MARKER } from "../lib/ai/mock-data";
import { DOC_TYPE, DOCX_TYPE, STALE_READING_MS } from "../lib/contracts/drafts";
import { PRIVATE_BUCKET } from "../tests/fixtures/seed";
import { serviceClient } from "../tests/db/env";
import { signInAs } from "./helpers/auth";
import { acquireLock, ROW_COUNTS_LOCK } from "./helpers/lock";
import { apartmentChoices, expectApartment, pickApartment } from "./helpers/apartment";

// Runs with AI_MOCK=1 (playwright.config.ts sets it for the dev server): the mock "reads" contract.pdf as
// MOCK_CONTRACT_FIELDS, fails on contract-fail.pdf, and answers not-a-lease.pdf with isLease:false.
// The browser uploads each file straight to storage, createDrafts adds "waiting" drafts, then each draft is read
// in its own request (POST /api/contracts/drafts/<id>/read), and the queue opens.
test.skip(({ isMobile }) => isMobile, "Li uploads and approves contracts on desktop (mobile project skipped)");
// The tests count properties/leases before and after, so they must not run alongside each other.
test.describe.configure({ mode: "serial" });

const fixture = (name: string) => readFileSync(path.join(process.cwd(), "e2e", "fixtures", name));
const CONTRACT = fixture("contract.pdf");
const CONTRACT_FAIL = fixture("contract-fail.pdf");
const NOT_A_LEASE = fixture("not-a-lease.pdf");

// Every uploaded file name carries RUN, so cleanup finds exactly what this run created.
const RUN = `${Date.now().toString(36)}${Math.floor(Math.random() * 1e6).toString(36)}`;
let counter = 0;
const fileName = (label: string) => `${label}-${RUN}-${++counter}.pdf`;

async function count(table: string): Promise<number> {
  const { count, error } = await serviceClient().from(table).select("*", { count: "exact", head: true });
  if (error) throw new Error(`count ${table}: ${error.message}`);
  return count ?? 0;
}

async function counts() {
  const [properties, leases, lease_tenants, guarantees, lease_documents] = await Promise.all(
    ["properties", "leases", "lease_tenants", "guarantees", "lease_documents"].map(count),
  );
  return { properties, leases, lease_tenants, guarantees, lease_documents };
}

async function draftsOfRun() {
  const { data, error } = await serviceClient()
    .from("contract_drafts")
    .select("id, path, original_name, status, extracted, error")
    .like("original_name", `%${RUN}%`);
  if (error) throw new Error(error.message);
  return data ?? [];
}

/** `apartment`: the option to pick in "לאיזו דירה?"; a new apartment unless the test says otherwise. */
type PickedFile = { name: string; buffer: Buffer; mimeType?: string; apartment?: string };

/** Picks the files again until the form shows them: right after a load the page may not listen to the input yet. */
async function setFiles(page: Page, files: { name: string; buffer: Buffer; mimeType: string }[]) {
  await expect(async () => {
    await page.getByLabel("קובצי חוזה").setInputFiles(files);
    await expect(pickedFile(page, files[0].name)).toBeVisible({ timeout: 1_000 });
  }).toPass({ timeout: 15_000 });
}

const apartmentOf = (page: Page, name: string) => pickedFile(page, name).getByRole("combobox", { name: /לאיזו דירה/ });

async function pick(page: Page, files: PickedFile[]) {
  await page.goto("/contracts/new");
  await expect(page.getByRole("heading", { name: "חוזה שכירות חדש", level: 1 })).toBeVisible();
  await setFiles(
    page,
    files.map((f) => ({ name: f.name, buffer: f.buffer, mimeType: f.mimeType ?? "application/pdf" })),
  );
  for (const f of files) {
    if (!f.mimeType) await pickApartment(apartmentOf(page, f.name), f.apartment ?? NEW_APARTMENT);
  }
}

async function upload(page: Page, files: PickedFile[]) {
  await pick(page, files);
  await page.getByRole("button", { name: "העלאה וקריאה" }).click();
  await expect(page).toHaveURL(/\/contracts\/queue/, { timeout: 30_000 });
  await expect(page.getByRole("heading", { name: "חוזים לבדיקה", level: 1 })).toBeVisible();
}

const pickedFile = (page: Page, name: string) => page.getByRole("list", { name: "הקבצים שנבחרו" }).getByRole("listitem").filter({ hasText: name });

const queueRow = (page: Page, name: string) => page.getByRole("table").getByRole("row").filter({ hasText: name });

async function openReview(page: Page, name: string) {
  await queueRow(page, name).getByRole("link", { name: "בדיקה" }).click();
  await expect(page.getByRole("heading", { name: "בדיקת חוזה", level: 1 })).toBeVisible();
}

const field = (page: Page, key: string) => page.locator(`[data-field="${key}"]`);

// The tests count rows in shared tables: hold ROW_COUNTS_LOCK from before the first count until the cleanup is done,
// so other specs that add rows there (lease-end, property's document test) wait.
let releaseRowCounts: (() => void) | undefined;

test.beforeEach(async ({ page }) => {
  releaseRowCounts = await acquireLock(ROW_COUNTS_LOCK);
  await signInAs(page, "li");
});

test.afterEach(async () => {
  try {
    await cleanUpRun();
  } finally {
    releaseRowCounts?.();
    releaseRowCounts = undefined;
  }
});

async function cleanUpRun() {
  const db = serviceClient();
  const drafts = await draftsOfRun();
  const paths = drafts.map((d) => d.path as string);
  if (paths.length) {
    const { data: docs } = await db.from("lease_documents").select("lease_id").in("path", paths);
    const leaseIds = [...new Set((docs ?? []).map((d) => d.lease_id as string))];
    if (leaseIds.length) {
      const { data: leases } = await db.from("leases").select("property_id").in("id", leaseIds);
      const propertyIds = [...new Set((leases ?? []).map((l) => l.property_id as string))];
      const { data: props } = await db.from("properties").select("owner_id").in("id", propertyIds);
      const ownerIds = [...new Set((props ?? []).map((p) => p.owner_id as string | null).filter((x): x is string => !!x))];
      // Tenants, guarantees and documents go with the lease (on delete cascade).
      await db.from("leases").delete().in("id", leaseIds);
      await db.from("properties").delete().in("id", propertyIds);
      // Owners created by the approvals (the seed owners have other names).
      if (ownerIds.length) await db.from("owners").delete().in("id", ownerIds).eq("name", MOCK_CONTRACT_FIELDS.ownerName!);
    }
    await db.storage.from(PRIVATE_BUCKET).remove(paths);
    await db.from("contract_drafts").delete().in("path", paths);
  }
}

test("an option notice date worked out from the contract's period says so", async ({ page }) => {
  const name = fileName("אופציה");
  await upload(page, [{ name, buffer: CONTRACT }]);
  // What the reading saves for "60 days before the end" (lib/ai/contract-extract.test.ts covers the reading itself).
  const [draft] = (await draftsOfRun()).filter((d) => d.original_name === name);
  const extracted = { ...MOCK_CONTRACT_FIELDS, optionMonths: 12, optionNoticeDate: "2027-11-01", optionNoticeBefore: { amount: 60, unit: "days" } };
  const { error } = await serviceClient().from("contract_drafts").update({ extracted }).eq("id", draft.id);
  expect(error).toBeNull();

  await openReview(page, name);
  const notice = page.getByLabel("מועד אחרון להודעה על אופציה");
  await expect(notice).toHaveValue("01/11/2027");
  await expect(notice).toHaveAccessibleDescription("חושב לפי החוזה: 60 יום לפני סוף השכירות");
});

test("upload a contract: the form is prefilled, not-found fields are marked, leaving saves nothing", async ({ page }) => {
  const before = await counts();
  const name = fileName("חוזה");
  await upload(page, [{ name, buffer: CONTRACT }]);

  const row = queueRow(page, name);
  await expect(row).toHaveCount(1);
  await expect(row.getByText("מוכן לבדיקה")).toBeVisible();

  await openReview(page, name);
  await expect(page.getByLabel("כתובת")).toHaveValue(MOCK_CONTRACT_FIELDS.address!);
  await expect(page.getByLabel("עיר")).toHaveValue(MOCK_CONTRACT_FIELDS.city!);
  await expect(page.getByLabel("שכר דירה חודשי")).toHaveValue(String(MOCK_CONTRACT_FIELDS.rent));
  await expect(page.getByLabel("תחילת השכירות")).toHaveValue(dayText(MOCK_CONTRACT_FIELDS.startDate!));
  await expect(field(page, "address")).not.toHaveClass(/field-missing/);
  await expect(field(page, "address")).not.toContainText("לא נמצא");

  // The mock found no option clause: empty and marked "לא נמצא".
  for (const key of ["optionMonths", "optionNoticeDate"]) {
    await expect(field(page, key)).toHaveClass(/field-missing/);
    await expect(field(page, key)).toContainText("לא נמצא");
    await expect(field(page, key).getByRole("textbox")).toHaveValue("");
  }
  await expect(page.getByLabel("אופציה (חודשים)")).toHaveAccessibleDescription(/לא נמצא/);

  // Tenants and guarantees are editable rows.
  const tenant1 = page.getByRole("group", { name: "דייר 1" });
  await expect(tenant1.getByLabel("שם")).toHaveValue(MOCK_CONTRACT_FIELDS.tenants[0].name);
  await expect(page.getByLabel(/ת\.ז|תעודת זהות/)).toHaveCount(0);

  // The builder's warranty: the contract gives a first day and a length, and the last day says it was worked out.
  await expect(page.getByLabel("תחילת הבדק")).toHaveValue(dayText(MOCK_CONTRACT_FIELDS.bedekStart));
  await expect(page.getByLabel("סוף הבדק")).toHaveValue(dayText(MOCK_CONTRACT_FIELDS.bedekEnd));
  await expect(page.getByLabel("סוף הבדק")).toHaveAccessibleDescription("חושב לפי החוזה: 12 חודשים מתחילת הבדק");
  await expect(page.getByRole("group", { name: "דייר 2" }).getByLabel("שם")).toHaveValue(MOCK_CONTRACT_FIELDS.tenants[1].name);
  await expect(page.getByRole("group", { name: "בטוחה 1" }).getByLabel("סוג")).toHaveValue("cheque");
  await expect(page.getByRole("group", { name: "בטוחה 2" }).getByLabel("הערות")).toHaveValue("ערב: דוד כץ");
  await page.getByRole("button", { name: "הוספת דייר" }).click();
  await expect(page.getByRole("group", { name: "דייר 3" })).toBeVisible();

  // The file opens through a short signed URL of the private bucket.
  await expect(page.getByRole("link", { name: "צפייה בקובץ" })).toHaveAttribute(
    "href",
    /\/storage\/v1\/object\/sign\/private\/contracts\/[0-9a-f-]{36}\.pdf\?token=/,
  );

  // Leave without approving: nothing is saved.
  await page.getByRole("textbox", { name: "כתובת" }).fill("רחוב אחר 1");
  await page.goto("/vendors");
  expect(await counts()).toEqual(before);
  const [draft] = await draftsOfRun();
  expect(draft.status).toBe("ready");
  expect(draft.path).toMatch(/^contracts\/[0-9a-f-]{36}\.pdf$/);
});

test("אשר ושמור creates the property, lease, tenants, guarantees and document", async ({ page }) => {
  const before = await counts();
  const name = fileName("חוזה לשמירה");
  await upload(page, [{ name, buffer: CONTRACT }]);
  await openReview(page, name);

  await page.getByLabel("אופציה (חודשים)").fill("12");
  await page.getByRole("button", { name: "אשר ושמור" }).click();
  // After saving, Li lands on the apartment's card.
  await expect(page).toHaveURL(/\/properties\/[0-9a-f-]{36}\?saved=1$/);
  await expect(page.getByText("החוזה נשמר בכרטיס הדירה")).toBeVisible();
  await expect(page.getByRole("heading", { level: 1 })).toContainText(MOCK_CONTRACT_FIELDS.address!);
  await page.goto("/contracts/queue");
  await expect(queueRow(page, name)).toHaveCount(0);

  const after = await counts();
  expect(after).toEqual({
    properties: before.properties + 1,
    leases: before.leases + 1,
    lease_tenants: before.lease_tenants + 2,
    guarantees: before.guarantees + 2,
    lease_documents: before.lease_documents + 1,
  });

  const db = serviceClient();
  const [draft] = await draftsOfRun();
  expect(draft.status).toBe("approved");
  const { data: doc } = await db.from("lease_documents").select("lease_id, kind").eq("path", draft.path).single();
  expect(doc!.kind).toBe("contract");
  const { data: lease } = await db.from("leases").select("*").eq("id", doc!.lease_id).single();
  expect(lease).toMatchObject({
    status: "active",
    start_date: MOCK_CONTRACT_FIELDS.startDate,
    end_date: MOCK_CONTRACT_FIELDS.endDate,
    rent: MOCK_CONTRACT_FIELDS.rent,
    option_months: 12,
    option_notice_date: null,
  });
  expect(lease!.token).toMatch(/^[0-9a-f]{48}$/);
  expect(lease!.token_created_at).toBeTruthy();
  const { data: property } = await db.from("properties").select("*, owners(name, phone)").eq("id", lease!.property_id).single();
  expect(property).toMatchObject({
    address: MOCK_CONTRACT_FIELDS.address,
    city: MOCK_CONTRACT_FIELDS.city,
    unit: MOCK_CONTRACT_FIELDS.unit,
    status: "occupied",
    bedek_start: MOCK_CONTRACT_FIELDS.bedekStart,
    bedek_end: MOCK_CONTRACT_FIELDS.bedekEnd,
    bedek_contractor_name: MOCK_CONTRACT_FIELDS.bedekContractorName,
    bedek_contractor_phone: MOCK_CONTRACT_FIELDS.bedekContractorPhone,
    owners: { name: MOCK_CONTRACT_FIELDS.ownerName, phone: MOCK_CONTRACT_FIELDS.ownerPhone },
  });
  const { data: tenants } = await db.from("lease_tenants").select("name, phone, id_number").eq("lease_id", lease!.id).order("name");
  expect(tenants).toEqual(
    expect.arrayContaining([
      { name: "נועה כץ", phone: "052-8882222", id_number: null },
      { name: "עמית כץ", phone: null, id_number: null },
    ]),
  );
  const { data: guarantees } = await db.from("guarantees").select("kind, amount, notes").eq("lease_id", lease!.id);
  expect(guarantees).toEqual(
    expect.arrayContaining([
      { kind: "cheque", amount: 15600, notes: null },
      { kind: "promissory", amount: 30000, notes: "ערב: דוד כץ" },
    ]),
  );
});

test("bulk: 3 files make 3 drafts, one failure doesn't stop the others, approving one saves exactly one", async ({ page }) => {
  const before = await counts();
  const a = fileName("חוזה א");
  const b = fileName("חוזה ב");
  const bad = fileName("סריקה גרועה");
  // Hold the reads until the progress has been checked: every file is uploaded first, then read.
  let releaseReads!: () => void;
  const readsHeld = new Promise<void>((r) => (releaseReads = r));
  const reads: string[] = [];
  await page.route("**/api/contracts/drafts/*/read", async (route) => {
    reads.push(route.request().url());
    await readsHeld;
    await route.continue();
  });
  await pick(page, [
    { name: a, buffer: CONTRACT },
    { name: bad, buffer: CONTRACT_FAIL },
    { name: b, buffer: CONTRACT },
  ]);
  for (const n of [a, bad, b]) await expect(pickedFile(page, n)).toContainText("מוכן להעלאה");
  await page.getByRole("button", { name: "העלאה וקריאה" }).click();
  await expect(page.getByRole("status").filter({ hasText: "קורא את החוזים" })).toHaveText("קורא את החוזים… (0 מתוך 3)");
  for (const n of [a, bad, b]) await expect(pickedFile(page, n)).toContainText("הועלה");
  // Three drafts wait in the DB before anything is read; at most 3 reads at a time.
  const waiting = await draftsOfRun();
  expect(waiting).toHaveLength(3);
  expect(waiting.every((d) => d.status === "waiting" || d.status === "reading")).toBe(true);
  await expect.poll(() => reads.length).toBe(3);
  releaseReads();
  await expect(page).toHaveURL(/\/contracts\/queue$/, { timeout: 30_000 });
  await page.unroute("**/api/contracts/drafts/*/read");

  const drafts = await draftsOfRun();
  expect(drafts).toHaveLength(3);
  expect(drafts.find((d) => d.original_name === bad)).toMatchObject({ status: "failed", extracted: null });
  expect(drafts.filter((d) => d.status === "ready")).toHaveLength(2);

  const rows = page.getByRole("table").getByRole("row").filter({ hasText: RUN });
  await expect(rows).toHaveCount(3);
  await expect(queueRow(page, a).getByText("מוכן לבדיקה")).toBeVisible();
  await expect(queueRow(page, b).getByText("מוכן לבדיקה")).toBeVisible();
  await expect(queueRow(page, bad).getByText("נכשל")).toBeVisible();

  // The failed one still opens: an empty form to fill by hand.
  await openReview(page, bad);
  await expect(page.getByText("לא הצלחתי לקרוא, מלאו ידנית")).toBeVisible();
  await expect(page.getByLabel("כתובת")).toHaveValue("");
  await expect(field(page, "address")).toContainText("לא נמצא");
  await expect(page.getByRole("button", { name: "אשר ושמור" })).toBeVisible();
  await page.getByRole("link", { name: "חזרה לרשימה" }).click();

  await openReview(page, a);
  await page.getByRole("button", { name: "אשר ושמור" }).click();
  await expect(page).toHaveURL(/\/properties\/[0-9a-f-]{36}\?saved=1$/);
  await page.goto("/contracts/queue");

  const after = await counts();
  expect(after.properties).toBe(before.properties + 1);
  expect(after.leases).toBe(before.leases + 1);
  await expect(rows).toHaveCount(2);
  await expect(queueRow(page, a)).toHaveCount(0);
  const left = await draftsOfRun();
  expect(Object.fromEntries(left.map((d) => [d.original_name, d.status]))).toEqual({
    [a]: "approved",
    [b]: "ready",
    [bad]: "failed",
  });
});

test("a file that is not a lease shows the notice; ביטול deletes the file and saves nothing", async ({ page }) => {
  const before = await counts();
  const name = fileName("חשבון חשמל");
  await upload(page, [{ name, buffer: NOT_A_LEASE }]);
  await openReview(page, name);

  await expect(page.getByText("זה לא נראה כמו חוזה שכירות")).toBeVisible();
  await expect(page.getByRole("button", { name: "אשר ושמור" })).toBeVisible();
  await expect(field(page, "city")).toContainText("לא נמצא");

  const [draft] = await draftsOfRun();
  await page.getByRole("button", { name: "ביטול" }).click();
  // Nothing is deleted until Li confirms in the dialog.
  const dialog = page.getByRole("dialog", { name: "לבטל את החוזה הזה?" });
  await expect(dialog).toBeVisible();
  await dialog.getByRole("button", { name: "כן, למחוק ולבטל" }).click();
  await expect(page).toHaveURL(/\/contracts\/queue$/);
  await expect(queueRow(page, name)).toHaveCount(0);

  const [cancelled] = await draftsOfRun();
  expect(cancelled.status).toBe("cancelled");
  const folder = await serviceClient().storage.from(PRIVATE_BUCKET).list("contracts", { search: draft.path.split("/")[1] });
  expect(folder.data ?? []).toHaveLength(0);
  expect(await counts()).toEqual(before);
});

test("a file that is not a PDF, Word file or photo gets its own Hebrew error and is not uploaded; the others are", async ({ page }) => {
  const good = fileName("חוזה טוב");
  const sheet = `טבלה-${RUN}-${++counter}.xlsx`;
  await pick(page, [
    { name: good, buffer: CONTRACT },
    { name: sheet, buffer: Buffer.from("not a contract"), mimeType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" },
  ]);
  await expect(pickedFile(page, sheet)).toContainText(`הקובץ "${sheet}" אינו PDF, Word או תמונה (JPEG או PNG).`);
  await expect(pickedFile(page, good)).toContainText("מוכן להעלאה");
  await page.getByRole("button", { name: "העלאה וקריאה" }).click();
  await expect(page).toHaveURL(/\/contracts\/queue\?uploadFailed=1$/, { timeout: 30_000 });
  await expect(page.getByRole("alert").filter({ hasText: "חלק מהקבצים לא הועלו (1)" })).toBeVisible();
  await expect(queueRow(page, good).getByText("מוכן לבדיקה")).toBeVisible();
  const drafts = await draftsOfRun();
  expect(drafts.map((d) => [d.original_name, d.status])).toEqual([[good, "ready"]]);
});

test("Word contracts: .docx and .doc are read like a PDF; a broken one is left for Li to fill in", async ({ page }) => {
  const files = [
    { name: `חוזה-${RUN}-${++counter}.docx`, buffer: fixture("word-contract.docx"), mimeType: DOCX_TYPE },
    { name: `חוזה-${RUN}-${++counter}.doc`, buffer: fixture("word-contract.doc"), mimeType: DOC_TYPE },
    { name: `שבור-${RUN}-${++counter}.docx`, buffer: Buffer.from("not a Word file"), mimeType: DOCX_TYPE },
  ];
  await pick(page, files);
  for (const f of files) await pickApartment(apartmentOf(page, f.name), NEW_APARTMENT);
  await page.getByRole("button", { name: "העלאה וקריאה" }).click();
  await expect(page).toHaveURL(/\/contracts\/queue$/, { timeout: 30_000 });
  const statuses = Object.fromEntries((await draftsOfRun()).map((d) => [d.original_name, d.status]));
  expect(files.map((f) => statuses[f.name])).toEqual(["ready", "ready", "failed"]);
  await openReview(page, files[0].name);
  await expect(page.getByLabel("שכר דירה חודשי")).toHaveValue(String(MOCK_CONTRACT_FIELDS.rent));
});

test("נסו לקרוא שוב on a failed draft reads it again: still failing stays failed, a passing read turns ready", async ({ page }) => {
  const stuck = fileName("סריקה גרועה");
  const flaky = fileName("סריקה חלקית");
  // Fails the first time these exact bytes are read (RUN makes them unique to this run), then reads fine.
  const FLAKY = Buffer.concat([CONTRACT, Buffer.from(`\n% ${MOCK_FAIL_ONCE_MARKER} ${RUN}\n`)]);
  await upload(page, [
    { name: stuck, buffer: CONTRACT_FAIL },
    { name: flaky, buffer: FLAKY },
  ]);
  await expect(queueRow(page, stuck).getByText("נכשל")).toBeVisible();
  await expect(queueRow(page, flaky).getByText("נכשל")).toBeVisible();
  // Only failed drafts offer it.
  await expect(page.getByRole("table").getByRole("row").filter({ hasText: RUN }).getByRole("button", { name: /נסו לקרוא שוב/ })).toHaveCount(2);

  const reads = waitForReadAction(page);
  await queueRow(page, stuck).getByRole("button", { name: "נסו לקרוא שוב" }).click();
  await reads;
  await expect(queueRow(page, stuck).getByRole("alert")).toHaveText("עדיין לא הצלחתי לקרוא. אפשר למלא ידנית.");
  await expect(queueRow(page, stuck).getByText("נכשל")).toBeVisible();

  await queueRow(page, flaky).getByRole("button", { name: "נסו לקרוא שוב" }).click();
  await expect(queueRow(page, flaky).getByText("מוכן לבדיקה")).toBeVisible();
  await expect(queueRow(page, flaky).getByRole("button", { name: "נסו לקרוא שוב" })).toHaveCount(0);

  const byName = Object.fromEntries((await draftsOfRun()).map((d) => [d.original_name, d]));
  expect(byName[stuck]).toMatchObject({ status: "failed", extracted: null, error: "extraction_failed" });
  expect(byName[flaky]).toMatchObject({ status: "ready", extracted: MOCK_CONTRACT_FIELDS, error: null });
});

test("a draft never read (the tab was closed) offers קרא עכשיו; one being read shows בקריאה", async ({ page }) => {
  const db = serviceClient();
  const make = async (label: string, status: string, readStartedAt: string | null) => {
    const name = fileName(label);
    const p = `contracts/${randomUUID()}.pdf`;
    const { error: upErr } = await db.storage.from(PRIVATE_BUCKET).upload(p, CONTRACT, { contentType: "application/pdf" });
    if (upErr) throw new Error(upErr.message);
    const { error } = await db.from("contract_drafts").insert({ path: p, original_name: name, status, read_started_at: readStartedAt });
    if (error) throw new Error(error.message);
    return name;
  };
  const waiting = await make("לא נקרא", "waiting", null);
  const reading = await make("בקריאה עכשיו", "reading", new Date().toISOString());
  const stuck = await make("תקוע", "reading", new Date(Date.now() - STALE_READING_MS - 60_000).toISOString());

  await page.goto("/contracts/queue");
  await expect(queueRow(page, waiting).getByText("ממתין")).toBeVisible();
  await expect(queueRow(page, reading).getByText("בקריאה", { exact: true })).toBeVisible();
  await expect(queueRow(page, reading).getByRole("button")).toHaveCount(0);
  await expect(queueRow(page, stuck).getByRole("button", { name: "קרא עכשיו" })).toBeVisible();

  // Opening one that was not read yet says so (not "couldn't read").
  await openReview(page, waiting);
  await expect(page.getByText("החוזה עוד לא נקרא.")).toBeVisible();
  await expect(page.getByText("לא הצלחתי לקרוא, מלאו ידנית")).toHaveCount(0);
  await page.getByRole("link", { name: "חזרה לרשימה" }).click();

  await queueRow(page, waiting).getByRole("button", { name: "קרא עכשיו" }).click();
  await expect(queueRow(page, waiting).getByText("מוכן לבדיקה")).toBeVisible();
  await queueRow(page, stuck).getByRole("button", { name: "קרא עכשיו" }).click();
  await expect(queueRow(page, stuck).getByText("מוכן לבדיקה")).toBeVisible();

  const byName = Object.fromEntries((await draftsOfRun()).map((d) => [d.original_name, d.status]));
  expect(byName).toEqual({ [waiting]: "ready", [reading]: "reading", [stuck]: "ready" });
});

/** Resolves when the next Server Action POST (extractDraft) on the queue page has answered. */
function waitForReadAction(page: Page) {
  return page.waitForResponse((r) => r.request().method() === "POST" && !!r.request().headers()["next-action"] && r.url().includes("/contracts/queue"));
}

async function makeApartment(address: string) {
  const { data, error } = await serviceClient()
    .from("properties")
    .insert({ address, city: "חולון", unit: "4", status: "vacant" })
    .select("id")
    .single();
  if (error) throw new Error(error.message);
  return data.id as string;
}

test("every contract needs an apartment: nothing is uploaded without one, or with one apartment for two files", async ({ page }) => {
  const street = `רחוב ${RUN} 12`;
  const id = await makeApartment(street);
  try {
    const a = fileName("סריקה");
    const b = fileName("עוד סריקה");
    await page.goto("/contracts/new");
    await setFiles(page, [a, b].map((name) => ({ name, buffer: CONTRACT, mimeType: "application/pdf" })));
    await expectApartment(apartmentOf(page, a), "");
    await page.getByRole("button", { name: "העלאה וקריאה" }).click();
    await expect(page.getByRole("alert").filter({ hasText: "לכל חוזה צריך לבחור דירה אחת" })).toBeVisible();
    await expect(apartmentOf(page, a)).toBeFocused();
    await expect(pickedFile(page, b)).toContainText("בחרו לאיזו דירה החוזה שייך.");

    await pickApartment(apartmentOf(page, a), id);
    await pickApartment(apartmentOf(page, b), id);
    await page.getByRole("button", { name: "העלאה וקריאה" }).click();
    await expect(pickedFile(page, a)).toContainText("הדירה הזו נבחרה ליותר מקובץ אחד.");
    expect(await draftsOfRun()).toEqual([]);

    // A file named after an apartment gets it picked already, to check.
    const named = `${street} דירה 4 - חוזה.pdf`;
    await setFiles(page, [{ name: named, buffer: CONTRACT, mimeType: "application/pdf" }]);
    await expectApartment(apartmentOf(page, named), id);
    await expect(pickedFile(page, named)).toContainText("זוהתה לפי שם הקובץ");
  } finally {
    await serviceClient().from("properties").delete().eq("id", id);
  }
});

test("from the apartment's card: the contract is saved into that apartment; a second file is its addendum", async ({ page }) => {
  const id = await makeApartment(`כתובת אחרת ${RUN} 9`);
  try {
    const before = await counts();
    const name = fileName("חוזה מהכרטיס");
    await page.goto(`/properties/${id}`);
    await page.getByRole("link", { name: "העלאת חוזה" }).click();
    await expect(page.getByRole("heading", { name: /^חוזה לדירה: כתובת אחרת/ })).toBeVisible();
    await setFiles(page, [{ name, buffer: CONTRACT, mimeType: "application/pdf" }]);
    await expectApartment(apartmentOf(page, name), id);
    await page.getByRole("button", { name: "העלאה וקריאה" }).click();
    await expect(page).toHaveURL(/\/contracts\/queue$/, { timeout: 30_000 });
    await expect(queueRow(page, name)).toContainText(`כתובת אחרת ${RUN} 9, דירה 4, חולון`);

    await openReview(page, name);
    await expectApartment(page.getByLabel("לאיזו דירה?"), id);
    // The address comes from the card; the contract names another one, so Li is told.
    await expect(field(page, "address")).toHaveCount(0);
    await expect(page.getByRole("alert").filter({ hasText: `בחוזה כתובה הכתובת ${MOCK_CONTRACT_FIELDS.address}` })).toBeVisible();
    await page.getByRole("button", { name: "אשר ושמור" }).click();
    await expect(page).toHaveURL(new RegExp(`/properties/${id}\\?saved=1$`));
    await expect(page.getByRole("link", { name: "העלאת חוזה" })).toHaveCount(0);
    const after = await counts();
    expect(after).toMatchObject({ properties: before.properties, leases: before.leases + 1, lease_documents: before.lease_documents + 1 });

    // The apartment has a contract now: it can still be chosen, and the file is saved as its addendum.
    const db = serviceClient();
    await db.from("leases").update({ rent: 4000, end_date: "2027-06-30" }).eq("property_id", id);
    const second = fileName("נספח");
    await page.goto("/contracts/new");
    await setFiles(page, [{ name: second, buffer: CONTRACT, mimeType: "application/pdf" }]);
    const picker = apartmentOf(page, second);
    await picker.fill(`כתובת אחרת ${RUN}`);
    await expect(apartmentChoices(picker).filter({ hasText: "יש חוזה, הקובץ יצורף כנספח" })).toHaveAttribute("data-value", id);
    await pickApartment(picker, id);
    await expect(pickedFile(page, second)).toContainText("הקובץ יצורף כנספח ויעדכן אותו");
    await page.getByRole("button", { name: "העלאה וקריאה" }).click();
    await expect(page).toHaveURL(/\/contracts\/queue$/, { timeout: 30_000 });
    await openReview(page, second);
    await expect(page.getByRole("status").filter({ hasText: "הקובץ יישמר כנספח" })).toBeVisible();
    await expect(field(page, "rent")).toContainText("רשום עכשיו: 4,000 ₪");
    await expect(field(page, "endDate")).toContainText("רשום עכשיו: 30/06/2027");
    await expect(page.getByRole("heading", { name: "דיירים" })).toHaveCount(0);
    await page.getByLabel("תחילת השכירות").fill("");
    await page.getByRole("button", { name: "אשר ושמור" }).click();
    await expect(page).toHaveURL(new RegExp(`/properties/${id}\\?saved=addendum$`));
    await expect(page.getByText("הנספח נשמר במסמכים")).toBeVisible();
    await expect(page.getByRole("region", { name: "מסמכים" }).getByRole("listitem")).toHaveCount(2);
    const { data: leases } = await db.from("leases").select("start_date, end_date, rent, lease_tenants(name)").eq("property_id", id);
    expect(leases).toHaveLength(1);
    expect(leases![0]).toMatchObject({ start_date: MOCK_CONTRACT_FIELDS.startDate, end_date: MOCK_CONTRACT_FIELDS.endDate, rent: MOCK_CONTRACT_FIELDS.rent });
    expect(leases![0].lease_tenants).toHaveLength(2);
  } finally {
    await serviceClient().from("leases").delete().eq("property_id", id);
    await serviceClient().from("properties").delete().eq("id", id);
  }
});

test("a draft from before, with no apartment: אשר ושמור asks for one and saves nothing", async ({ page }) => {
  const db = serviceClient();
  const name = fileName("ישן");
  const p = `contracts/${randomUUID()}.pdf`;
  await db.storage.from(PRIVATE_BUCKET).upload(p, CONTRACT, { contentType: "application/pdf" });
  const { error } = await db.from("contract_drafts").insert({ path: p, original_name: name, status: "ready", extracted: MOCK_CONTRACT_FIELDS });
  if (error) throw new Error(error.message);
  const before = await counts();
  await page.goto("/contracts/queue");
  await expect(queueRow(page, name)).toContainText("לא נבחרה דירה");
  await openReview(page, name);
  await page.getByRole("button", { name: "אשר ושמור" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "בחרו לאיזו דירה החוזה שייך." })).toBeVisible();
  expect(await counts()).toEqual(before);
});

test("leaving before saving asks the same question as ביטול: staying keeps the contract, leaving deletes it", async ({ page }) => {
  const names = [fileName("קישור"), fileName("חזור"), fileName("חיפוש")];
  await upload(page, names.map((name) => ({ name, buffer: NOT_A_LEASE })));
  const dialog = page.getByRole("dialog", { name: "לבטל את החוזה הזה?" });
  const menu = page.getByRole("navigation", { name: "תפריט ראשי" });
  const yes = dialog.getByRole("button", { name: "כן, למחוק ולבטל" });
  const statusOf = async (name: string) => (await draftsOfRun()).find((d) => d.original_name === name)?.status;

  // "חזרה לרשימה" leaves the file in the list, so it doesn't ask.
  await openReview(page, names[0]);
  await page.getByRole("link", { name: "חזרה לרשימה" }).click();
  await expect(page).toHaveURL(/\/contracts\/queue$/);

  // A link of the menu.
  await openReview(page, names[0]);
  await field(page, "city").getByRole("textbox").fill("חיפה");
  await menu.getByRole("link", { name: "ספקים" }).click();
  await expect(dialog).toContainText("הקובץ שהועלה יימחק");
  await dialog.getByRole("button", { name: "ביטול" }).click();
  await expect(page).toHaveURL(/\/contracts\/queue\/.+/);
  await expect(field(page, "city").getByRole("textbox")).toHaveValue("חיפה");
  expect(await statusOf(names[0])).not.toBe("cancelled");
  await menu.getByRole("link", { name: "ספקים" }).click();
  await yes.click();
  await expect(page).toHaveURL(/\/vendors$/);
  expect(await statusOf(names[0])).toBe("cancelled");

  // The back button: asks every time, and keeps what was typed.
  await page.goto("/contracts/queue");
  await openReview(page, names[1]);
  await field(page, "city").getByRole("textbox").fill("עכו");
  for (let i = 0; i < 2; i++) {
    await page.goBack();
    await expect(dialog).toBeVisible();
    await dialog.getByRole("button", { name: "ביטול" }).click();
    await expect(field(page, "city").getByRole("textbox")).toHaveValue("עכו");
  }
  await page.goBack();
  await yes.click();
  await expect(page).toHaveURL(/\/contracts\/queue$/);
  await expect(queueRow(page, names[1])).toHaveCount(0);
  expect(await statusOf(names[1])).toBe("cancelled");

  // The search box.
  await openReview(page, names[2]);
  await page.getByRole("searchbox").fill("ביאליק");
  await page.getByRole("searchbox").press("Enter");
  await yes.click();
  await expect(page).toHaveURL(/\/search\?q=/);
  expect(await statusOf(names[2])).toBe("cancelled");
});
