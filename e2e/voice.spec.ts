import { randomUUID } from "node:crypto";
import { dayText } from "../lib/dates";
import { expect, test, type Page } from "@playwright/test";
import { todayInIsrael } from "../lib/leases/reminders";
import { serviceClient } from "../tests/db/env";
import { signInAs } from "./helpers/auth";
import { ROW_COUNTS_LOCK, withLock } from "./helpers/lock";
import { expectApartment } from "./helpers/apartment";

// Voice from the phone (Task 17), with AI_MOCK=1 (lib/ai/mock-data.ts mockCommand). The browser's speech recognition
// is replaced by a fake one that "hears" window.__say. Nothing is saved before the tap.

const db = serviceClient();
test.skip(({ isMobile }) => !isMobile, "the microphone is on the phone");

/** A vacant and a rented apartment with an address of their own, removed at the end with all that hangs on them. */
async function withApartment(run: (a: { id: string; address: string; leaseId: string }) => Promise<void>) {
  await withLock(ROW_COUNTS_LOCK, async () => {
    const address = `קולית ${Math.floor(1000 + Math.random() * 9000)}`;
    const { data: p } = await db.from("properties").insert({ address, city: "חולון", status: "occupied" }).select("id").single();
    const { data: l } = await db.from("leases").insert({ property_id: p!.id, rent: 5000 }).select("id").single();
    try {
      await run({ id: p!.id, address, leaseId: l!.id });
    } finally {
      await db.from("tickets").delete().eq("property_id", p!.id);
      await db.from("reminders").delete().eq("property_id", p!.id);
      await db.from("leases").delete().eq("property_id", p!.id);
      await db.from("properties").delete().eq("id", p!.id);
    }
  });
}

/** Installs the fake speech recognition; `say` sets what it hears next ("" = silence, null = no permission). */
async function fakeSpeech(page: Page) {
  await page.addInitScript(() => {
    const w = window as unknown as { __say: string | null; SpeechRecognition: unknown; webkitSpeechRecognition: unknown };
    w.__say = "";
    class Fake {
      onresult?: (e: unknown) => void;
      onerror?: (e: unknown) => void;
      onend?: () => void;
      start() {
        setTimeout(() => {
          if (w.__say === null) this.onerror?.({ error: "not-allowed" });
          else if (w.__say) this.onresult?.({ results: [[{ transcript: w.__say }]] });
          this.onend?.();
        }, 50);
      }
      abort() {}
      stop() {}
    }
    w.SpeechRecognition = w.webkitSpeechRecognition = Fake;
  });
}
const say = (page: Page, text: string | null) => page.evaluate((t) => ((window as unknown as { __say: string | null }).__say = t), text);
const rentOf = async (leaseId: string) => (await db.from("leases").select("rent").eq("id", leaseId).single()).data!.rent;

test.beforeEach(async ({ page }) => {
  test.setTimeout(90_000);
  await fakeSpeech(page);
  await signInAs(page, "tal");
});

test("a new price: said, shown beside the old one, and saved only on the tap", async ({ page }) => {
  await withApartment(async ({ address, leaseId, id }) => {
    await page.goto("/vendors");
    await say(page, `המחיר ב${address} עלה ל-5,500`);
    await page.getByRole("button", { name: "לדבר" }).click();
    const s = page.locator("#voice-sheet");
    await expect(s.getByRole("heading")).toHaveText("עדכון מחיר");
    await expectApartment(s.getByLabel("דירה", { exact: true }), id);
    await expect(s.getByLabel(/שכר דירה חדש/)).toHaveValue("5500");
    await expect(s).toContainText("5,000");
    expect(await rentOf(leaseId)).toBe(5000);

    // Li changed it meanwhile: the old suggestion is not saved over hers.
    await db.from("leases").update({ rent: 5200 }).eq("id", leaseId);
    await s.getByRole("button", { name: "אישור ושמירת המחיר" }).click();
    await expect(s.getByRole("alert")).toContainText("השתנה בינתיים");
    expect(await rentOf(leaseId)).toBe(5200);

    await s.getByRole("button", { name: "להקליט שוב" }).click();
    await expect(s).toContainText("5,200");
    await s.getByRole("button", { name: "אישור ושמירת המחיר" }).click();
    await expect(s).toContainText("המחיר החדש נשמר.");
    expect(await rentOf(leaseId)).toBe(5500);
    await s.getByRole("link", { name: "לצפייה" }).click();
    await expect(page).toHaveURL(new RegExp(`/properties/${id}$`));
  });
});

test("a fault and a reminder; the reminder shows on the morning screen until it is done", async ({ page }) => {
  await withApartment(async ({ address, id }) => {
    await page.goto("/");
    const s = page.locator("#voice-sheet");
    await say(page, `יש נזילה ב${address}`);
    await page.getByRole("button", { name: "לדבר" }).click();
    await expect(s.getByLabel("סוג התקלה")).toHaveValue("מים ואינסטלציה");
    await s.getByRole("button", { name: "אישור ופתיחת התקלה" }).click();
    await expect(s).toContainText("התקלה נפתחה.");
    const { data: faults } = await db.from("tickets").select("status, category").eq("property_id", id);
    expect(faults).toEqual([{ status: "new", category: "מים ואינסטלציה" }]);

    const what = `להתקשר ${randomUUID().slice(0, 8)}`;
    await say(page, `תזכיר לי היום ${what} ב${address}`);
    await s.getByRole("button", { name: "עוד פקודה" }).click();
    await expect(s.getByLabel("לתאריך")).toHaveValue(dayText(todayInIsrael()));
    await s.getByRole("button", { name: "אישור ושמירת התזכורת" }).click();
    await expect(s).toContainText("התזכורת נשמרה.");
    await s.getByRole("button", { name: "סגירה" }).click();
    const row = page.getByRole("region", { name: "לטפל היום" }).getByRole("listitem").filter({ hasText: what });
    await expect(row.locator(".status")).toHaveText("היום");
    await row.getByRole("button", { name: "בוצע" }).click();
    await expect(row).toHaveCount(0);
  });
});

test("no microphone: typing the sentence adds an apartment, once", async ({ page }) => {
  await withLock(ROW_COUNTS_LOCK, async () => {
    const address = `מוקלדת ${Math.floor(1000 + Math.random() * 9000)}`;
    try {
      await page.goto("/");
      const s = page.locator("#voice-sheet");
      await say(page, null);
      await page.getByRole("button", { name: "לדבר" }).click();
      await expect(s).toContainText("המיקרופון לא זמין כאן");
      const add = async () => {
        await s.getByLabel("המשפט שלכם").fill(`תוסיף דירה ב${address} בחולון במחיר 4800`);
        await s.getByRole("button", { name: "המשך" }).click();
        await expect(s.getByLabel("רחוב ומספר בית")).toHaveValue(address);
        await expect(s.getByLabel("עיר")).toHaveValue("חולון");
        await s.getByRole("button", { name: "אישור והוספת הדירה" }).click();
      };
      await add();
      await expect(s).toContainText("הדירה נוספה.");
      const { data } = await db.from("properties").select("status, asking_price, approval_limit").eq("address", address);
      expect(data).toEqual([{ status: "vacant", asking_price: 4800, approval_limit: 500 }]);

      await s.getByRole("button", { name: "סגירה" }).click();
      await page.getByRole("button", { name: "לדבר" }).click();
      await expect(s).toContainText("המיקרופון לא זמין כאן");
      await add();
      await expect(s.getByRole("alert")).toContainText("כבר קיימת");
    } finally {
      await db.from("properties").delete().eq("address", address);
    }
  });
});

test("what is not one of the four actions, and a failed reading, change nothing and say so", async ({ page }) => {
  await page.goto("/");
  const s = page.locator("#voice-sheet");
  await say(page, "מה שלומך");
  await page.getByRole("button", { name: "לדבר" }).click();
  await expect(s).toContainText("לא הבנו מה לעשות");
  await say(page, "בדיקת-כשל-קול");
  await s.getByRole("button", { name: "להקליט שוב" }).click();
  await expect(s).toContainText("לא הצלחנו להבין כרגע");
  await say(page, "");
  await s.getByRole("button", { name: "להקליט שוב" }).click();
  await expect(s).toContainText("לא שמענו כלום");
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
});
