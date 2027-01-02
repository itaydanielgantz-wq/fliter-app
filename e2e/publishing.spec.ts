import { expect, test } from "@playwright/test";
import { addDays, todayInIsrael } from "../lib/leases/reminders";
import { instantDayText } from "../lib/dates";
import { serviceClient } from "../tests/db/env";
import { signInAs } from "./helpers/auth";
import { acquireLock, ROW_COUNTS_LOCK } from "./helpers/lock";

// From an empty apartment to a post: photos → a time by itself → what Muse sees → posted.
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64");

test("an empty apartment gets photos, a time and a place on the Muse link, without a house number", async ({ page, browser, isMobile }, info) => {
  test.setTimeout(120_000); // it may wait for the lock
  const release = await acquireLock(ROW_COUNTS_LOCK); // it adds an apartment for a moment
  const db = serviceClient();
  const street = `רחוב הבדיקה ${info.project.name === "mobile" ? "הנייד" : "הרחב"}`;
  const { data } = await db
    .from("properties")
    .insert({ address: `${street} 77`, city: "חולון", unit: "9", status: "vacant", asking_price: 6500, rooms: 3, notes: "הערה פנימית" })
    .select("id")
    .single();
  const id = data!.id as string;
  try {
    await signInAs(page, "tal");
    await page.goto("/publishing");
    const card = page.getByRole("article", { name: new RegExp(street) });
    await expect(card).toContainText("צריך לצלם");
    await card.getByLabel("צילום או בחירת תמונות").setInputFiles({ name: "a.png", mimeType: "image/png", buffer: PNG });
    await card.getByRole("button", { name: "העלאת התמונות" }).click();

    // The time and the text came by themselves.
    await expect(card.getByLabel("נוסח הפוסט")).toHaveValue(new RegExp(`להשכרה בחולון, ${street}\\n`));
    await expect(card.getByLabel("נוסח הפוסט")).toHaveValue(/6,500 ₪/);

    // Another day: Muse doesn't see it yet. Then today.
    const muse = await (await browser.newContext()).newPage(); // signed out
    const link = (await page.getByRole("link", { name: "מה Muse רואה היום" }).getAttribute("href"))!;
    const seen = muse.getByRole("article", { name: new RegExp(street) });
    const setDay = async (day: string) => {
      await card.getByLabel("תאריך פרסום").fill(day);
      await card.getByRole("button", { name: "שמירה" }).click();
      await expect.poll(async () => (await db.from("listings").select("publish_on").eq("property_id", id).single()).data!.publish_on).toBe(day);
    };
    await setDay(addDays(todayInIsrael(), 5));
    await muse.goto(link);
    await expect(muse.getByRole("heading", { level: 1 })).toContainText("מה לפרסם היום");
    await expect(seen).toHaveCount(0);
    await setDay(todayInIsrael());
    await expect(card.getByLabel("תאריך פרסום")).toHaveValue(instantDayText(new Date().toISOString()));
    expect(await card.getByLabel("תאריך פרסום").evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(0); // the whole date shows
    await muse.reload();
    await expect(seen).toContainText("6,500 ₪");
    await expect(seen.getByRole("img")).toHaveJSProperty("naturalWidth", 1);
    const html = await muse.content();
    expect(html).not.toContain(`${street} 77`);
    expect(html).not.toContain("הערה פנימית");
    await expect(seen).not.toContainText("77");
    if (isMobile) expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);

    await seen.getByRole("button", { name: /סימון שפורסם/ }).click();
    await expect(seen).toHaveCount(0);
    await page.reload();
    await expect(card).toContainText("פורסמה ב-");
    await muse.context().close();
  } finally {
    const { data: photos } = await db.from("property_photos").select("path").eq("property_id", id);
    if (photos?.length) await db.storage.from("private").remove(photos.map((p) => p.path as string));
    await db.from("property_photos").delete().eq("property_id", id);
    await db.from("properties").delete().eq("id", id);
    release();
  }
});

test("a business post reaches the Muse link only after it is approved", async ({ page, isMobile }) => {
  const [title, key] = isMobile ? ["פייסבוק: מי עונה לדייר", "facebook-2027-01-10"] : ["פייסבוק: היכרות", "facebook-2027-01-03"];
  const db = serviceClient();
  try {
    await signInAs(page, "li");
    const { data } = await db.from("posting_link").select("token").single();
    const seen = page.getByRole("article", { name: title.replace("פייסבוק", "פוסט של העסק") });
    await page.goto(`/muse/${data!.token}`);
    await expect(seen).toHaveCount(0);
    await page.goto("/promotion");
    const card = page.getByRole("article", { name: title });
    // Right after a load the page may not listen yet, and then the day goes back to the planned one.
    await expect(async () => {
      await card.getByLabel("יום הפרסום בעמוד העסקי").fill(todayInIsrael());
      await card.getByRole("button", { name: /אישור לפרסום|שינוי היום/ }).click();
      await expect(card).toContainText(`מאושר ל-${instantDayText(todayInIsrael())}`, { timeout: 2_000 });
    }).toPass({ timeout: 15_000 });
    await page.goto(`/muse/${data!.token}`);
    await expect(seen).toBeVisible();
  } finally {
    await db.from("promotion_approvals").delete().eq("post_key", key);
  }
});

test("a wrong Muse link shows nothing", async ({ page }) => {
  await page.goto(`/muse/${"0".repeat(48)}`);
  await expect(page.getByText("הקישור לא תקין")).toBeVisible();
  await expect(page.getByRole("article")).toHaveCount(0);
});

test("a vacated apartment without an asked rent offers the last one, and saving it gives a time", async ({ page, isMobile }, info) => {
  test.setTimeout(120_000);
  const release = await acquireLock(ROW_COUNTS_LOCK);
  const db = serviceClient();
  const street = `רחוב השכר ${info.project.name === "mobile" ? "הנייד" : "הרחב"}`;
  const { data } = await db.from("properties").insert({ address: `${street} 5`, city: "חולון", status: "vacant" }).select("id").single();
  const id = data!.id as string;
  try {
    await db.from("leases").insert({ property_id: id, rent: 5800, status: "ended", end_date: addDays(todayInIsrael(), -1) });
    await db.from("property_photos").insert({ property_id: id, path: `photos/${id}/a.jpg`, kind: "listing" });
    await signInAs(page, "tal");
    await page.goto("/publishing");
    const card = page.getByRole("article", { name: new RegExp(street) });
    const rent = card.getByLabel("שכר מבוקש לחודש, בשקלים");
    await expect(rent).toHaveValue("5800");
    if (isMobile) await expect(page.getByRole("button", { name: "לדבר" })).toBeHidden();

    const save = card.getByRole("button", { name: "שמירה וקביעת מועד" });
    await rent.fill("2600000"); // a sale price
    await save.click();
    await expect(card.getByRole("alert")).toContainText("כתבו את שכר הדירה לחודש");
    await rent.fill("6,000");
    await save.click();
    await expect(card.getByLabel("נוסח הפוסט")).toHaveValue(/6,000 ₪/);
    expect((await db.from("listings").select("property_id").eq("property_id", id)).data).toHaveLength(1);
  } finally {
    await db.from("property_photos").delete().eq("property_id", id);
    await db.from("leases").delete().eq("property_id", id);
    await db.from("properties").delete().eq("id", id);
    release();
  }
});
