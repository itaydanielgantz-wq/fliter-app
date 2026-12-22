import { readFileSync } from "node:fs";
import path from "node:path";
import { expect, test } from "@playwright/test";
import { MOCK_QA_QUOTE } from "../lib/ai/mock-data";
import { DOCX_TYPE } from "../lib/contracts/drafts";
import { serviceClient } from "../tests/db/env";
import { PRIVATE_BUCKET, SEED_LEASES, SEED_PROPERTIES } from "../tests/fixtures/seed";
import { signInAs } from "./helpers/auth";
import { BIALIK_LEASE_LOCK, ROW_COUNTS_LOCK, withLock } from "./helpers/lock";

// A lease whose contract is only a photo can't be searched (a photo can't be cited): the answer says so
// and links to the file, instead of the misleading "לא מצאתי את זה בחוזה".

const PHOTO = path.join(__dirname, "fixtures", "photo.jpg");
const WORD = path.join(__dirname, "fixtures", "word-contract.docx");
const bialik = SEED_PROPERTIES.bialik;
const bialikLabel = `${bialik.address}, ${bialik.city}, דירה ${bialik.unit}`;

test.beforeEach(async ({ page }) => {
  await signInAs(page, "tal");
});

test("a lease with only a contract photo says it can't be searched and links to the file", async ({ page }, testInfo) => {
  await withLock(BIALIK_LEASE_LOCK, () =>
    withLock(ROW_COUNTS_LOCK, async () => {
      const svc = serviceClient();
      const objectPath = `contracts/e2e-ask-photo-${testInfo.project.name}-${Date.now()}.jpg`;
      const { error: upErr } = await svc.storage
        .from(PRIVATE_BUCKET)
        .upload(objectPath, readFileSync(PHOTO), { contentType: "image/jpeg" });
      if (upErr) throw new Error(upErr.message);
      const { data, error } = await svc
        .from("lease_documents")
        .insert({ lease_id: SEED_LEASES.bialikActive.id, path: objectPath, kind: "contract" })
        .select("id")
        .single();
      if (error) throw new Error(error.message);
      const docId = data!.id as string;
      try {
        await page.goto("/ask");
        await page.getByLabel("דירה", { exact: true }).selectOption({ label: bialikLabel });
        await page.getByLabel("השאלה").fill("כמה שכר הדירה?");
        await page.getByRole("button", { name: "שאל" }).click();
        const answer = page.getByTestId("ask-answer");
        await expect(answer).toContainText("החוזה שמור כתמונה ולכן אי אפשר לחפש בו. פתחו את החוזה");
        await expect(answer).not.toContainText("לא מצאתי את זה בחוזה");
        const open = answer.getByRole("link", { name: /פתח חוזה/ });
        await expect(open).toHaveCount(1);
        await expect(open).toHaveAttribute("href", `/api/contract-file/${docId}`);
        await expect(open).toHaveAttribute("target", "_blank");
      } finally {
        await svc.from("lease_documents").delete().eq("id", docId);
        await svc.storage.from(PRIVATE_BUCKET).remove([objectPath]);
      }
    }),
  );
});

test("a Word contract is answered with the cited clause, without a page number", async ({ page }, testInfo) => {
  await withLock(BIALIK_LEASE_LOCK, () =>
    withLock(ROW_COUNTS_LOCK, async () => {
      const svc = serviceClient();
      const objectPath = `contracts/e2e-ask-word-${testInfo.project.name}-${Date.now()}.docx`;
      const { error: upErr } = await svc.storage.from(PRIVATE_BUCKET).upload(objectPath, readFileSync(WORD), { contentType: DOCX_TYPE });
      if (upErr) throw new Error(upErr.message);
      const { data, error } = await svc
        .from("lease_documents")
        .insert({ lease_id: SEED_LEASES.bialikActive.id, path: objectPath, kind: "contract" })
        .select("id")
        .single();
      if (error) throw new Error(error.message);
      try {
        await page.goto("/ask");
        await page.getByLabel("דירה", { exact: true }).selectOption({ label: bialikLabel });
        await page.getByLabel("השאלה").fill("כמה שכר הדירה?");
        await page.getByRole("button", { name: "שאל" }).click();
        const answer = page.getByTestId("ask-answer");
        await expect(answer).toContainText(MOCK_QA_QUOTE);
        await expect(answer).not.toContainText("עמוד");
        await expect(answer.getByRole("link", { name: "פתח חוזה" })).toHaveAttribute("href", `/api/contract-file/${data!.id}`);
      } finally {
        await svc.from("lease_documents").delete().eq("id", data!.id);
        await svc.storage.from(PRIVATE_BUCKET).remove([objectPath]);
      }
    }),
  );
});
