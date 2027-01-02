import path from "node:path";
import { expect, test } from "@playwright/test";
import { NEW_APARTMENT } from "../lib/contracts/apartment";
import { isPhotoPdf } from "../lib/contracts/photo-pdf";
import { serviceClient } from "../tests/db/env";
import { PRIVATE_BUCKET } from "../tests/fixtures/seed";
import { pickApartment } from "./helpers/apartment";
import { signInAs } from "./helpers/auth";

// A contract of several pages, photographed on the phone page after page, is one contract with one apartment.
const PHOTO = path.join(__dirname, "fixtures", "photo.jpg");

test("photographed pages make one contract, in order, and a page can be removed", async ({ page }) => {
  await signInAs(page, "tal");
  const started = new Date(Date.now() - 1000).toISOString();
  await page.goto("/contracts/new");
  const camera = page.getByLabel("צילום עמוד");
  // "צילום עמוד" opens the camera at once; the other button never asks for it (Itay, 2.1.2027).
  await expect(camera).toHaveAttribute("capture", "environment");
  await expect(page.getByLabel("בחירת תמונות של העמודים")).not.toHaveAttribute("capture");
  const pages = page.getByRole("list", { name: "עמודי החוזה" }).getByRole("listitem");
  await expect(async () => {
    await camera.setInputFiles(PHOTO);
    await expect(pages).toHaveCount(1, { timeout: 2_000 });
  }).toPass({ timeout: 15_000 });
  await page.getByLabel("צילום העמוד הבא").setInputFiles(PHOTO);
  await expect(pages).toHaveCount(2);
  await page.getByLabel("בחירת תמונות של העמודים").setInputFiles([PHOTO, PHOTO]);
  await expect(pages).toHaveCount(4);
  await page.getByRole("button", { name: "הסרת עמוד 2" }).click();
  await expect(pages).toHaveCount(3);

  const rows = page.getByRole("list", { name: "הקבצים שנבחרו" }).getByRole("listitem").filter({ hasText: "חוזה מצולם" });
  await expect(rows).toHaveCount(1);
  await expect(rows).toContainText("3 עמודים");
  await pickApartment(rows.getByRole("combobox"), NEW_APARTMENT);
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow).toBeLessThanOrEqual(0);

  const added = page.waitForResponse((r) => /\/api\/contracts\/drafts\/[0-9a-f-]{36}\/read$/.test(r.url()));
  await page.getByRole("button", { name: "העלאה וקריאה" }).click();
  const id = (await added).url().split("/").at(-2)!;
  await expect(page).toHaveURL(/\/contracts\/queue$/, { timeout: 30_000 });

  const db = serviceClient();
  const { data: draft } = await db.from("contract_drafts").select("path, original_name, status, created_at").eq("id", id).single();
  try {
    expect(draft).toMatchObject({ original_name: "חוזה מצולם.pdf", status: "ready", path: expect.stringMatching(/\.pdf$/) });
    expect(draft!.created_at > started).toBe(true);
    const { data: file } = await db.storage.from(PRIVATE_BUCKET).download(draft!.path as string);
    const bytes = new Uint8Array(await file!.arrayBuffer());
    expect(isPhotoPdf(bytes)).toBe(true);
    expect(new TextDecoder("latin1").decode(bytes)).toContain("/Count 3");
  } finally {
    await db.storage.from(PRIVATE_BUCKET).remove([draft!.path as string]);
    await db.from("contract_drafts").delete().eq("id", id);
  }
});

test("leaving with photographed pages that were not uploaded asks first", async ({ page }) => {
  await signInAs(page, "tal");
  await page.goto("/");
  await page.goto("/contracts/new");
  const pages = page.getByRole("list", { name: "עמודי החוזה" }).getByRole("listitem");
  await expect(async () => {
    // Before the page is ready nothing listens, and picking the same file again is not a change: clear it first.
    await page.getByLabel("צילום עמוד").setInputFiles([]);
    await page.getByLabel("צילום עמוד").setInputFiles(PHOTO);
    await expect(pages).toHaveCount(1, { timeout: 2_000 });
  }).toPass({ timeout: 15_000 });
  const dialog = page.getByRole("dialog", { name: "לבטל את החוזה הזה?" });
  const other = page.locator('a[href="/properties"]:visible').first();
  await other.click();
  await expect(dialog).toContainText("לא יישמרו");
  await dialog.getByRole("button", { name: "ביטול" }).click();
  await expect(pages).toHaveCount(1);
  await page.goBack();
  await expect(dialog).toBeVisible();
  await dialog.getByRole("button", { name: "ביטול" }).click();
  await expect(pages).toHaveCount(1);
  await other.click();
  await dialog.getByRole("button", { name: "כן, לבטל ולצאת" }).click();
  await expect(page).toHaveURL(/\/properties$/);
});
