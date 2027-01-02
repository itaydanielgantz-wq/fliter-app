import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import path from "node:path";
import { expect, test } from "@playwright/test";
import { PRIVATE_BUCKET } from "../tests/fixtures/seed";
import { serviceClient } from "../tests/db/env";
import { signInAs } from "./helpers/auth";
import { ROW_COUNTS_LOCK, withLock } from "./helpers/lock";

// "סיום ניהול": an owner who left. Li archives and restores; only the admin deletes for good.
test.skip(({ isMobile }) => isMobile, "Li ends management on desktop (mobile project skipped)");

test("an owner who left: archive both apartments, bring one back, delete the other for good", async ({ page, browser }) => {
  test.setTimeout(180_000);
  await withLock(ROW_COUNTS_LOCK, async () => {
    const db = serviceClient();
    const tag = randomUUID().slice(0, 6);
    const insert = async (table: string, row: object) => {
      const { data, error } = await db.from(table).insert(row).select("*").single();
      if (error) throw new Error(`${table}: ${error.message}`);
      return data as Record<string, string>;
    };
    const owner = await insert("owners", { name: `בעלים ${tag}` });
    const rented = await insert("properties", { address: `השקמה ${tag}`, city: "חולון", owner_id: owner.id, status: "occupied" });
    const empty = await insert("properties", { address: `האלון ${tag}`, city: "חולון", owner_id: owner.id, status: "vacant" });
    const lease = await insert("leases", { property_id: rented.id, rent: 5000, status: "active" });
    await insert("lease_tenants", { lease_id: lease.id, name: "שוכר בדיקה", phone: "050-7654321" });
    await insert("guarantees", { lease_id: lease.id, kind: "cheque", amount: 5000 });
    const fault = await insert("tickets", { property_id: rented.id, lease_id: lease.id, category: "חשמל", opened_by: "staff" });
    const reminder = `לבדוק ${tag}`;
    await insert("reminders", { text: reminder, property_id: rented.id });
    const file = `photos/${rented.id}/${randomUUID()}.jpg`;
    const up = await db.storage.from(PRIVATE_BUCKET).upload(file, readFileSync(path.join(__dirname, "fixtures/photo.jpg")), { contentType: "image/jpeg" });
    expect(up.error).toBeNull();
    await insert("property_photos", { property_id: rented.id, path: file, kind: "handover" });

    try {
      await signInAs(page, "li");
      await page.goto("/");
      await expect(page.getByText(reminder)).toBeVisible();
      await page.goto(`/properties/${rented.id}`);
      await page.getByRole("link", { name: "סיום ניהול" }).click();
      await expect(page.getByRole("heading", { level: 1 })).toContainText(owner.name);
      await expect(page.getByText("תקלה פתוחה אחת, בטוחה אחת")).toBeVisible();
      await page.getByRole("button", { name: "להעביר 2 דירות לארכיון" }).click();

      await expect(page).toHaveURL(/\/properties\/archive\?moved=2/);
      const row = page.getByRole("row").filter({ hasText: rented.address });
      await expect(row).toBeVisible();
      await expect(page.getByRole("button", { name: "מחיקה לצמיתות" })).toHaveCount(0); // Li can't

      // Gone from the lists, the dashboard, the faults and the posting.
      for (const url of ["/", "/properties", "/tickets", "/publishing"]) {
        await page.goto(url);
        await expect(page.getByRole("heading", { level: 1 }).first()).toBeVisible();
        await expect(page.getByText(tag)).toHaveCount(0);
      }
      const tenant = await browser.newPage();
      await tenant.goto(`/t/${lease.token}`);
      await expect(tenant.getByText("הקישור כבר לא פעיל")).toBeVisible();
      await tenant.close();

      // The card and the fault are still there to read, with nothing to do on them.
      await page.goto(`/properties/${rented.id}`);
      await expect(page.getByText("הדירה בארכיון")).toBeVisible();
      await expect(page.getByText("שוכר בדיקה").first()).toBeVisible();
      await expect(page.getByRole("link", { name: "עריכת הדירה" })).toHaveCount(0);
      await page.goto(`/tickets/${fault.id}`);
      await expect(page.getByText("לצפייה בלבד")).toBeVisible();
      await expect(page.getByRole("region", { name: "סגירת התקלה" })).toHaveCount(0);
      await page.goto(`/properties/${rented.id}/edit`); // streamed, so the status is 200; the page is "not found"
      await expect(page.getByRole("heading", { level: 1 })).toContainText("לא נמצא");
      await expect(page.getByLabel("כתובת")).toHaveCount(0);

      await page.goto("/properties/archive");
      await page.getByRole("row").filter({ hasText: empty.address }).getByRole("button", { name: "החזרה לניהול" }).click();
      await expect(page).toHaveURL(new RegExp(`/properties/${empty.id}\\?restored=1`));
      await page.goto("/properties");
      await expect(page.getByRole("link", { name: new RegExp(empty.address) })).toBeVisible();

      // Seven years later the admin is reminded, and deletes.
      await db.from("properties").update({ archived_at: "2018-05-01T10:00:00Z" }).eq("id", rented.id);
      await page.context().clearCookies();
      await signInAs(page, "itay");
      await page.goto("/");
      await expect(page.getByText("בארכיון יותר מ-7 שנים")).toBeVisible();
      await page.getByRole("link", { name: "לארכיון" }).click();
      const old = page.getByRole("row").filter({ hasText: rented.address });
      await expect(old).toContainText("עברו 7 שנים");
      await old.getByRole("button", { name: "מחיקה לצמיתות" }).click();
      await old.getByRole("button", { name: "ביטול" }).click();
      await expect(old).toBeVisible();
      await old.getByRole("button", { name: "מחיקה לצמיתות" }).click();
      await old.getByRole("button", { name: "כן, למחוק לצמיתות" }).click();
      await expect(page).toHaveURL(/deleted=1/);
      await expect(page.getByText(rented.address)).toHaveCount(0);
      expect((await db.from("properties").select("id").eq("id", rented.id)).data).toEqual([]);
      expect((await db.storage.from(PRIVATE_BUCKET).download(file)).error).not.toBeNull();
      expect((await db.from("owners").select("id").eq("id", owner.id)).data).toHaveLength(1); // the other apartment came back
    } finally {
      await db.storage.from(PRIVATE_BUCKET).remove([file]);
      for (const id of [rented.id, empty.id]) {
        await db.from("tickets").delete().eq("property_id", id);
        await db.from("leases").delete().eq("property_id", id);
        await db.from("properties").delete().eq("id", id);
      }
      await db.from("owners").delete().eq("id", owner.id);
    }
  });
});
