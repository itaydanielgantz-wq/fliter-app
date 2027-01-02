import path from "node:path";
import { expect, test } from "@playwright/test";
import { MOCK_QA_ANSWER, MOCK_SAVED_ANSWER, MOCK_QA_FAIL_MARKER, MOCK_QA_QUOTE } from "../lib/ai/mock-data";
import { serviceClient } from "../tests/db/env";
import { PRIVATE_BUCKET, SEED_LEASES, SEED_PROPERTIES, SEED_TENANTS } from "../tests/fixtures/seed";
import { signInAs } from "./helpers/auth";
import { BIALIK_LEASE_LOCK, acquireLock, withLock } from "./helpers/lock";
import { apartmentChoices, pickApartment } from "./helpers/apartment";

// Contract Q&A with AI_MOCK=1 (see lib/ai/client.ts): the rent is answered from the saved details, without the contract;
// "תוכי" -> NOT_FOUND, "דירה" -> a cited answer on page 1,
// MOCK_QA_FAIL_MARKER -> refusal. Runs on desktop (Li) and mobile 375px (Tal).

const CONTRACT_PDF = path.join(__dirname, "fixtures", "contract.pdf");
const LEGAL_LINE = "התשובה עוזרת למצוא מידע ואינה ייעוץ משפטי";
const dizengoff = SEED_PROPERTIES.dizengoff;
const dizengoffLabel = `${dizengoff.address}, דירה ${dizengoff.unit}, ${dizengoff.city} · ${SEED_TENANTS.dana.name}`;

let docId: string;
let objectPath: string;
// One contract on the lease at a time: what is saved about its clauses depends on its files.
let release: (() => void) | undefined;

test.beforeEach(async ({ page }, testInfo) => {
  release = await acquireLock("ask-dizengoff-contract");
  // Give the dizengoff active lease a contract PDF for this test only.
  const svc = serviceClient();
  objectPath = `contracts/e2e-ask-${testInfo.project.name}-${Date.now()}-${testInfo.workerIndex}.pdf`;
  const { readFileSync } = await import("node:fs");
  const { error: upErr } = await svc.storage
    .from(PRIVATE_BUCKET)
    .upload(objectPath, readFileSync(CONTRACT_PDF), { contentType: "application/pdf" });
  if (upErr) throw new Error(upErr.message);
  const { data, error } = await svc
    .from("lease_documents")
    .insert({ lease_id: SEED_LEASES.dizengoffActive.id, path: objectPath, kind: "contract" })
    .select("id")
    .single();
  if (error) throw new Error(error.message);
  docId = data!.id as string;
  await signInAs(page, "tal");
});

test.afterEach(async () => {
  const svc = serviceClient();
  await svc.from("lease_documents").delete().eq("id", docId);
  await svc.storage.from(PRIVATE_BUCKET).remove([objectPath]);
  release?.();
  release = undefined;
});

const IN_CONTRACT = "מי צובע את הדירה ביציאה?";

test("what is saved in the system is answered from there, even when the contract can't be opened", async ({ page }) => {
  // Without the file, an answer from the contract would fail.
  await serviceClient().storage.from(PRIVATE_BUCKET).remove([objectPath]);
  await page.goto("/ask");
  await pickApartment(page.getByLabel("דירה", { exact: true }), dizengoff.id);
  await page.getByLabel("השאלה").fill("כמה שכר הדירה?");
  await page.getByRole("button", { name: "שאל" }).click();
  const answer = page.getByTestId("ask-answer");
  await expect(answer).toContainText(MOCK_SAVED_ANSWER);
  await expect(answer.getByRole("blockquote")).toHaveText(/^שכר דירה חודשי: [\d,]+ ₪$/);
  await expect(answer).toContainText("מקור: הנתונים ששמורים במערכת");
  await expect(answer.getByTestId("ask-clause")).toContainText("לא הצלחתי לחפש את הסעיף כרגע");
  await expect(answer.getByRole("link", { name: "לכרטיס הדירה" })).toHaveAttribute("href", `/properties/${dizengoff.id}`);
  await expect(page.getByText(LEGAL_LINE)).toBeVisible();
});

test("under an answer from the system: the contract's clause, its page and a link; the second time the contract is not opened", async ({ page }) => {
  const ask = async () => {
    await page.goto("/ask");
    await pickApartment(page.getByLabel("דירה", { exact: true }), dizengoff.id);
    await page.getByLabel("השאלה").fill("כמה שכר הדירה?");
    await page.getByRole("button", { name: "שאל" }).click();
    await expect(page.getByTestId("ask-answer")).toContainText(MOCK_SAVED_ANSWER);
    const clause = page.getByTestId("ask-clause");
    await expect(clause.getByRole("blockquote")).toHaveText(MOCK_QA_QUOTE);
    await expect(clause).toContainText("עמוד 1");
    await expect(clause.getByRole("link", { name: "פתח חוזה" })).toHaveAttribute("href", /^\/api\/contract-file\/[0-9a-f-]{36}\?page=1$/);
  };
  await ask();
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow).toBeLessThanOrEqual(0);
  // Without the file, the clause can only come from what was saved.
  await serviceClient().storage.from(PRIVATE_BUCKET).remove([objectPath]);
  await ask();
});

test("at /ask: a parrot question is not found, a question only the contract answers shows the quote, page and link", async ({ page }) => {
  await page.goto("/ask");
  await expect(page.getByRole("heading", { name: "שאלה על חוזה", level: 1 })).toBeVisible();
  await expect(page.getByText(LEGAL_LINE)).toBeVisible();

  // Only occupied apartments are offered.
  const picker = page.getByLabel("דירה", { exact: true });
  await picker.click();
  await expect(apartmentChoices(picker).filter({ hasText: dizengoff.address })).toHaveText(dizengoffLabel);
  await expect(apartmentChoices(picker).filter({ hasText: SEED_PROPERTIES.herzl.address })).toHaveCount(0);
  await pickApartment(picker, dizengoff.id);

  const questionBox = page.getByLabel("השאלה");
  await questionBox.fill("האם מותר לגדל תוכי בדירה?");
  await page.getByRole("button", { name: "שאל" }).click();
  await expect(page.getByTestId("ask-answer")).toHaveText("לא מצאתי את זה בחוזה");
  await expect(page.getByRole("blockquote")).toHaveCount(0);
  await expect(page.getByText(LEGAL_LINE)).toBeVisible();

  await questionBox.fill(IN_CONTRACT);
  await page.getByRole("button", { name: "שאל" }).click();
  const answer = page.getByTestId("ask-answer");
  await expect(answer).toContainText(MOCK_QA_ANSWER);
  await expect(answer.getByRole("blockquote")).toHaveText(MOCK_QA_QUOTE);
  await expect(answer).toContainText("עמוד 1");
  const open = answer.getByRole("link", { name: "פתח חוזה" });
  // The mock cites the first document of the lease; another parallel run may add its own, so match the shape.
  await expect(open).toHaveAttribute("href", /^\/api\/contract-file\/[0-9a-f-]{36}\?page=1$/);
  await expect(open).toHaveAttribute("target", "_blank");
  await expect(page.getByText(LEGAL_LINE)).toBeVisible();

  // Nothing overflows sideways at 375px.
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow).toBeLessThanOrEqual(0);
});

test("a failed answer shows 'לא הצלחתי לענות כרגע'", async ({ page }) => {
  await page.goto("/ask");
  await pickApartment(page.getByLabel("דירה", { exact: true }), dizengoff.id);
  await page.getByLabel("השאלה").fill(`שאלה ${MOCK_QA_FAIL_MARKER}`);
  await page.getByRole("button", { name: "שאל" }).click();
  await expect(page.getByTestId("ask-answer")).toHaveText("לא הצלחתי לענות כרגע");
  await expect(page.getByText(LEGAL_LINE)).toBeVisible();
});

test("on the apartment card: ask what only the contract says and open the cited page", async ({ page }) => {
  await page.goto(`/properties/${dizengoff.id}`);
  const section = page.getByRole("region", { name: "שאלה על חוזה" });
  await expect(section.getByText(LEGAL_LINE)).toBeVisible();
  await section.getByLabel("השאלה").fill(IN_CONTRACT);
  await section.getByRole("button", { name: "שאל" }).click();
  await expect(section.getByRole("blockquote")).toHaveText(MOCK_QA_QUOTE);
  await expect(section.getByRole("link", { name: "פתח חוזה" })).toHaveAttribute(
    "href",
    /^\/api\/contract-file\/[0-9a-f-]{36}\?page=1$/,
  );
});

test("an apartment with no contract file says so and offers to upload one, not 'not in the contract'", async ({ page }) => {
  const bialik = SEED_PROPERTIES.bialik; // its seed lease has no documents
  await withLock(BIALIK_LEASE_LOCK, async () => {
    await page.goto("/ask");
    await pickApartment(page.getByLabel("דירה", { exact: true }), bialik.id);
    await page.getByLabel("השאלה").fill("מותר לגדל כלב?");
    await page.getByRole("button", { name: "שאל" }).click();
    const answer = page.getByTestId("ask-answer");
    await expect(answer).toContainText("לדירה הזו עוד לא הועלה חוזה");
    await expect(answer).not.toContainText("לא מצאתי");
    await answer.getByRole("link", { name: "העלאת חוזה" }).click();
    await expect(page).toHaveURL(new RegExp(`/contracts/new\\?property=${bialik.id}$`));
    await expect(page.getByRole("heading", { name: new RegExp(`חוזה לדירה: ${bialik.address}`) })).toBeVisible();
  });
});
