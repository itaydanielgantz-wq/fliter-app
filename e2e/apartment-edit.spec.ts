import { randomUUID } from "node:crypto";
import { expect, test, type Page } from "@playwright/test";
import { SEED_OWNERS } from "../tests/fixtures/seed";
import { serviceClient } from "../tests/db/env";
import { signInAs } from "./helpers/auth";
import { ROW_COUNTS_LOCK, withLock } from "./helpers/lock";

// Adding an apartment by hand and editing it (Task 13). Works on its own apartment, never on a seed one.

const db = serviceClient();
const region = (page: Page, name: string) => page.getByRole("region", { name });

async function removeApartment(address: string) {
  const { data } = await db.from("properties").select("id, owner_id").eq("address", address);
  for (const p of data ?? []) {
    await db.from("tickets").delete().eq("property_id", p.id);
    await db.from("leases").delete().eq("property_id", p.id);
    await db.from("properties").delete().eq("id", p.id);
  }
  await db.from("owners").delete().like("name", `%${address.slice(-8)}`);
}

test("adding an apartment by hand, then editing its limit, warranty and rent", async ({ page, isMobile }) => {
  test.setTimeout(90_000);
  const tag = randomUUID().slice(0, 8);
  const address = `רחוב הבדיקה ${tag}`;
  await signInAs(page, isMobile ? "tal" : "li");
  await withLock(ROW_COUNTS_LOCK, async () => {
    try {
      await page.goto("/properties");
      await page.locator("main").getByRole("link", { name: "דירה חדשה" }).click();
      await expect(page.getByRole("heading", { name: "דירה חדשה", level: 1 })).toBeVisible();

      // Missing address: a Hebrew message, nothing saved.
      const alert = page.getByRole("main").getByRole("alert");
      await page.getByRole("button", { name: "הוספת הדירה" }).click();
      await expect(alert).toHaveText("כתבו את הכתובת.");

      await page.getByLabel("רחוב ומספר בית").fill(address);
      await page.getByLabel("עיר", { exact: true }).fill("חולון");
      await expect(page.getByLabel("סף אישור (₪)")).toHaveValue("500");
      await page.getByLabel("בעל הדירה", { exact: true }).selectOption({ label: "בעל דירה חדש" });
      await page.getByLabel("שם בעל הדירה").fill(`בעלים ${tag}`);
      // A mistake keeps everything that was typed.
      await page.getByLabel("מחיר מבוקש (₪ לחודש)").fill("הרבה");
      await page.getByRole("button", { name: "הוספת הדירה" }).click();
      await expect(alert).toContainText("שכר הדירה במספרים");
      await expect(page.getByLabel("רחוב ומספר בית")).toHaveValue(address);
      await expect(page.getByLabel("שם בעל הדירה")).toHaveValue(`בעלים ${tag}`);
      await page.getByLabel("מחיר מבוקש (₪ לחודש)").fill("6,100");
      if (isMobile) expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
      await page.getByRole("button", { name: "הוספת הדירה" }).click();

      await expect(page).toHaveURL(/\/properties\/[0-9a-f-]{36}\?updated=new$/);
      const id = new URL(page.url()).pathname.split("/").pop()!;
      await expect(page.getByRole("main").getByText("פנויה", { exact: true })).toBeVisible();
      await expect(region(page, "בעל הדירה")).toContainText(`בעלים ${tag}`);
      await expect(region(page, "פרטי הדירה")).toContainText("6,100");

      // It gets a lease, and then the same field is the rent in the lease.
      await db.from("leases").insert({ property_id: id, rent: 5000, start_date: "2026-01-01", end_date: "2030-01-01" });
      // A fault of 700 waits for the owner at 500, and no longer once the limit is 900.
      const { data: fault } = await db
        .from("tickets")
        .insert({ property_id: id, category: "אחר", description: `תקלה ${tag}`, status: "awaiting_owner", estimated_cost: 700, opened_by: "staff" })
        .select("id")
        .single();
      await page.getByRole("link", { name: "עריכת הדירה" }).click();
      await expect(page.getByLabel("שכר דירה (₪ לחודש)")).toHaveValue("5000");
      await page.getByLabel("שכר דירה (₪ לחודש)").fill("5,500");
      await page.getByLabel("סף אישור (₪)").fill("900");
      // The fee is a percent of the rent or a fixed amount, never both.
      await page.getByLabel("דמי ניהול: מחיר קבוע (₪ לחודש)").fill("350");
      await page.getByLabel("דמי ניהול: עמלה (% משכר הדירה)").fill("8");
      await page.getByRole("button", { name: "שמירת השינויים" }).click();
      await expect(alert).toContainText("רק אחד מהשניים");
      await page.getByLabel("דמי ניהול: מחיר קבוע (₪ לחודש)").fill("");
      await page.getByLabel("בעל הדירה", { exact: true }).selectOption(SEED_OWNERS.levi.id);
      // Day first, in every browser; two digits bring their slash.
      await page.getByLabel("עד תאריך", { exact: true }).pressSequentially("05012035");
      await expect(page.getByLabel("עד תאריך", { exact: true })).toHaveValue("05/01/2035");
      await page.getByLabel("שם הקבלן").fill("קבלן הבדיקה");
      await page.getByRole("button", { name: "שמירת השינויים" }).click();

      await expect(page).toHaveURL(new RegExp(`/properties/${id}\\?updated=1$`));
      await expect(region(page, "החוזה")).toContainText("5,500");
      await expect(region(page, "בעל הדירה")).toContainText(SEED_OWNERS.levi.name);
      await expect(region(page, "בעל הדירה")).toContainText("900");
      await expect(region(page, "בעל הדירה")).toContainText("8%");
      await expect(region(page, "בעל הדירה")).toContainText("440"); // 8% of 5,500
      await expect(page.getByRole("note", { name: "תקופת בדק" })).toContainText("קבלן הבדיקה");
      await expect(page.getByRole("note", { name: "תקופת בדק" })).toContainText("05/01/2035");
      const { data: after } = await db.from("tickets").select("status").eq("id", fault!.id).single();
      expect(after!.status).toBe("new");
    } finally {
      await removeApartment(address);
    }
  });
});

test("a form opened before someone else's change does not overwrite it", async ({ page, isMobile }) => {
  test.skip(isMobile, "the same server action on both sizes");
  const tag = randomUUID().slice(0, 8);
  const address = `רחוב הבדיקה ${tag}`;
  await signInAs(page, "li");
  await withLock(ROW_COUNTS_LOCK, async () => {
    try {
      const { data } = await db.from("properties").insert({ address, city: "חולון", asking_price: 5000 }).select("id").single();
      await page.goto(`/properties/${data!.id}/edit`);
      await page.getByLabel("עיר", { exact: true }).fill("בת ים");
      await db.from("properties").update({ asking_price: 5500 }).eq("id", data!.id); // Tal, from his phone
      await page.getByRole("button", { name: "שמירת השינויים" }).click();
      await expect(page.getByRole("main").getByRole("alert")).toContainText("השתנו מאז שפתחתם את הטופס");
      const { data: after } = await db.from("properties").select("city, asking_price").eq("id", data!.id).single();
      expect(after).toEqual({ city: "חולון", asking_price: 5500 });
    } finally {
      await removeApartment(address);
    }
  });
});

test("the guarantees of the lease are added, changed and removed in the apartment form", async ({ page, isMobile }) => {
  test.setTimeout(90_000);
  const tag = randomUUID().slice(0, 8);
  const address = `רחוב הבדיקה ${tag}`;
  await signInAs(page, isMobile ? "tal" : "li");
  await withLock(ROW_COUNTS_LOCK, async () => {
    try {
      const { data: p } = await db.from("properties").insert({ address, city: "חולון", status: "occupied" }).select("id").single();
      const { data: lease } = await db.from("leases").insert({ property_id: p!.id, rent: 5000, start_date: "2026-01-01" }).select("id").single();
      await db.from("guarantees").insert({ lease_id: lease!.id, kind: "cheque", amount: 1000, returned: true });

      await page.goto(`/properties/${p!.id}/edit`);
      const first = page.getByRole("group", { name: "בטוחה 1" });
      await expect(first.getByLabel("סכום (₪)")).toHaveValue("1000");
      await first.getByLabel("סכום (₪)").fill("2,500");
      await page.getByRole("button", { name: "הוספת בטוחה" }).click();
      const second = page.getByRole("group", { name: "בטוחה 2" });
      await second.getByLabel("הערות").fill("ערב: דן");
      await page.getByRole("button", { name: "שמירת השינויים" }).click();
      await expect(page.getByRole("main").getByRole("alert")).toHaveText("בחרו סוג לכל בטוחה.");
      await expect(second.getByLabel("הערות")).toHaveValue("ערב: דן"); // what was typed stays
      await second.getByLabel("סוג").selectOption({ label: "ערבות בנקאית" });
      if (isMobile) expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
      await page.getByRole("button", { name: "שמירת השינויים" }).click();

      await expect(region(page, "בטוחות")).toContainText("2,500");
      await expect(region(page, "בטוחות")).toContainText("ערב: דן");
      const { data: kept } = await db.from("guarantees").select("returned").eq("lease_id", lease!.id).eq("kind", "cheque").single();
      expect(kept!.returned).toBe(true);

      await page.goto(`/properties/${p!.id}/edit`);
      await page.getByRole("button", { name: "הסרת בטוחה" }).first().click();
      await page.getByRole("button", { name: "הסרת בטוחה" }).first().click();
      await page.getByRole("button", { name: "שמירת השינויים" }).click();
      await expect(region(page, "בטוחות")).toContainText("אין בטוחות בחוזה");
    } finally {
      await removeApartment(address);
    }
  });
});
