import { expect, test } from "@playwright/test";
import { SEED_VENDORS } from "../tests/fixtures/seed";
import { serviceClient } from "../tests/db/env";
import { signInAs } from "./helpers/auth";
import { acquireLock, VENDORS_LOCK } from "./helpers/lock";

// Li's vendor book is a desktop screen (1280px).
test.skip(({ isMobile }) => isMobile, "Li's vendor book is tested at desktop size (mobile project skipped)");

// Every vendor this worker creates has RUN in its name, so cleanup finds all of them (re-runs stay clean).
const RUN = `${Date.now().toString(36)}${Math.floor(Math.random() * 1e6).toString(36)}`;
let counter = 0;
const uniqueName = (prefix: string) => `${prefix} ${RUN}${++counter}`;

let releaseVendors: (() => void) | undefined;

test.beforeEach(async ({ page }) => {
  releaseVendors = await acquireLock(VENDORS_LOCK);
  await signInAs(page, "li");
});

test.afterEach(async () => {
  // Clean up only the vendors this worker created (the seed vendors stay).
  const { error } = await serviceClient().from("vendors").delete().like("name", `%${RUN}%`);
  releaseVendors?.();
  releaseVendors = undefined;
  if (error) throw new Error(`cleanup failed: ${error.message}`);
});

test("add a vendor, filter by חשמל, see it and open a WhatsApp message to it", async ({ page }) => {
  const name = uniqueName("ספק בדיקה");

  await page.goto("/vendors");
  await expect(page.getByRole("heading", { name: "ספקים", level: 1 })).toBeVisible();
  // The add form is not on this screen: it opens from "+ חדש" in the top bar, or from "ספק חדש" in the header.
  await expect(page.getByRole("form", { name: "הוספת ספק" })).toHaveCount(0);
  await page.getByRole("button", { name: "חדש", exact: true }).click();
  await page.locator("#new-menu").getByRole("link", { name: "ספק חדש" }).click();
  await expect(page.getByRole("heading", { name: "ספק חדש", level: 1 })).toBeVisible();

  const addForm = page.getByRole("form", { name: "הוספת ספק" });
  await addForm.getByLabel("שם").fill(name);
  await addForm.getByLabel("טלפון").fill("050-5551234");
  await addForm.getByLabel("תחומים").fill("חשמל, מזגנים");
  await addForm.getByRole("button", { name: "הוספת ספק" }).click();

  await expect(page.getByRole("status").filter({ hasText: "הספק נשמר." })).toBeVisible();
  const table = page.getByRole("table");
  await expect(table.getByRole("row").filter({ hasText: name })).toBeVisible();

  await page.getByRole("navigation", { name: "סינון לפי תחום" }).getByRole("link", { name: "חשמל", exact: true }).click();
  await expect(page).toHaveURL(/\/vendors\?trade=/);
  const row = table.getByRole("row").filter({ hasText: name });
  await expect(row).toBeVisible();
  await expect(table.getByRole("row").filter({ hasText: SEED_VENDORS.moti.name })).toBeVisible();
  await expect(table.getByRole("row").filter({ hasText: SEED_VENDORS.yossi.name })).toHaveCount(0);

  await row.getByRole("button", { name: "שלח הודעה" }).click();
  const wa = page.getByRole("link", { name: `שלח בוואטסאפ ל${name}` });
  await expect(wa).toHaveAttribute("href", /^https:\/\/wa\.me\/972505551234\?text=/);
  await expect(page.getByText("נפתח בוואטסאפ")).toBeVisible();

  await page.getByRole("navigation", { name: "סינון לפי תחום" }).getByRole("link", { name: "הכל", exact: true }).click();
  await expect(table.getByRole("row").filter({ hasText: SEED_VENDORS.yossi.name })).toBeVisible();
});

test("edit a vendor's phone and trades", async ({ page }) => {
  const name = uniqueName("ספק עריכה");
  const { error } = await serviceClient().from("vendors").insert({ name, phone: "050-5550099", trades: ["צבע"] });
  if (error) throw new Error(error.message);

  await page.goto("/vendors");
  const row = page.getByRole("row").filter({ hasText: name });
  await row.getByRole("button", { name: "עריכה" }).click();
  const editForm = page.getByRole("form", { name: `עריכת ${name}` });
  await editForm.getByLabel("טלפון").fill("052-5550098");
  await editForm.getByLabel("תחומים").fill("צבע, גבס");
  await editForm.getByRole("button", { name: "שמירה" }).click();

  const updated = page.getByRole("row").filter({ hasText: name });
  await expect(updated).toContainText("052-5550098");
  await expect(updated).toContainText("גבס");
});

test("paste a list, preview it, then save all", async ({ page }) => {
  const a = uniqueName("הדבקה א");
  const b = uniqueName("הדבקה ב");

  await page.goto("/vendors");
  await page.getByRole("region", { name: "הדבקת רשימה" }).getByLabel("רשימת ספקים").fill(`${a} – אינסטלציה – 050-5551111\n${b}, חשמל`);
  await page.getByRole("button", { name: "תצוגה מקדימה" }).click();
  const preview = page.getByRole("region", { name: "תצוגה מקדימה" });
  await expect(preview.getByText(a)).toBeVisible();
  await expect(preview.getByText(b)).toBeVisible();
  await expect(preview.getByText("חסר טלפון")).toBeVisible();
  await preview.getByRole("button", { name: "שמירת 2 ספקים" }).click();
  // The preview is a table too: wait until it closes, so the rows below are the saved ones (and cleanup finds them).
  await expect(preview).toBeHidden();

  await expect(page.getByRole("table").getByRole("row").filter({ hasText: a })).toContainText("050-5551111");
  await expect(page.getByRole("table").getByRole("row").filter({ hasText: b })).toContainText("חשמל");
});

test("adding a vendor with no name shows a Hebrew message and keeps the phone", async ({ page }) => {
  await page.goto("/vendors/new");
  const addForm = page.getByRole("form", { name: "הוספת ספק" });
  await expect(addForm).toHaveAttribute("novalidate", "");
  await addForm.getByLabel("טלפון").fill("050-1112233");
  await addForm.getByRole("button", { name: "הוספת ספק" }).click();
  await expect(addForm.getByRole("alert")).toHaveText("חסר שם לספק.");
  await expect(addForm.getByLabel("טלפון")).toHaveValue("050-1112233");
});
