import { randomUUID } from "node:crypto";
import { expect, test, type Locator } from "@playwright/test";
import { serviceClient } from "../tests/db/env";
import { signInAs } from "./helpers/auth";
import { apartmentChoices, expectApartment, pickApartment } from "./helpers/apartment";
import { ROW_COUNTS_LOCK, withLock } from "./helpers/lock";

// Choosing an apartment, on every screen that asks for one, with apartments that share an address and have no flat number.

const db = serviceClient();
type Homes = { street: string; tenant: string; ids: string[] };

/** Six rented apartments at one address: three with nothing to tell them apart, two floors, and one with a tenant. */
async function withLookalikes(run: (homes: Homes) => Promise<void>) {
  await withLock(ROW_COUNTS_LOCK, async () => {
    const tag = randomUUID().slice(0, 6);
    const street = `תאומים${tag} 148`;
    const tenant = `דיירת ${tag}`;
    const home = { address: street, city: "תל אביב", status: "occupied", floor: null as string | null };
    const { data, error } = await db
      .from("properties")
      .insert([home, home, home, { ...home, floor: "1" }, { ...home, floor: "2" }, home])
      .select("id");
    if (error) throw new Error(error.message);
    const ids = data.map((p) => p.id as string);
    try {
      const { data: lease, error: failed } = await db.from("leases").insert({ property_id: ids[5], status: "active" }).select("id").single();
      if (failed) throw new Error(failed.message);
      const { error: noTenant } = await db.from("lease_tenants").insert({ lease_id: lease.id, name: tenant });
      if (noTenant) throw new Error(noTenant.message);
      await run({ street, tenant, ids });
    } finally {
      await db.from("leases").delete().eq("property_id", ids[5]);
      await db.from("properties").delete().in("id", ids);
    }
  });
}

/** Every option of the open list, as the eye sees it. No two may be the same. */
async function expectAllDifferent(picker: Locator, street: string) {
  const texts = (await apartmentChoices(picker).allInnerTexts()).map((t) => t.replace(/[\u200e\u200f]/g, "").replace(/\s+/g, " ").trim());
  expect(texts.filter((t) => t.includes(street))).toHaveLength(6);
  expect([...new Set(texts)]).toEqual(texts);
}

test.beforeEach(async ({ page }) => {
  test.setTimeout(120_000);
  await signInAs(page, "li");
});

test("no two options have the same text, on every screen that picks an apartment", async ({ page }) => {
  await withLookalikes(async ({ street }) => {
    for (const url of ["/ask", "/tickets/new", "/tickets", "/contracts/new"]) {
      await test.step(url, async () => {
        await page.goto(url);
        let picker = page.getByLabel("דירה", { exact: true });
        if (url === "/contracts/new") {
          picker = page.getByRole("combobox", { name: /לאיזו דירה/ });
          await expect(async () => {
            await page.getByLabel("קובצי חוזה").setInputFiles({ name: "סריקה.pdf", mimeType: "application/pdf", buffer: Buffer.from("%PDF-1.4") });
            await expect(picker).toBeVisible({ timeout: 1_000 });
          }).toPass();
        }
        await expect(async () => {
          await picker.click();
          await expect(page.getByRole("listbox")).toBeVisible({ timeout: 1_000 });
        }).toPass();
        await expectAllDifferent(picker, street);
      });
    }
  });
});

test("typing a street or a tenant's name narrows the list; Enter chooses, Escape and leaving put the last choice back", async ({ page }) => {
  await withLookalikes(async ({ street, tenant, ids }) => {
    await page.goto("/tickets/new");
    const picker = page.getByLabel("דירה", { exact: true });
    await pickApartment(picker, ids[3]);
    await expect(picker).toHaveValue(`${street}, קומה 1, תל אביב`);

    await picker.fill(street.split(" ")[0]);
    await expect(apartmentChoices(picker)).toHaveCount(6);
    await picker.press("Escape");
    await expect(page.getByRole("listbox")).toBeHidden();
    await expect(picker).toHaveValue(`${street}, קומה 1, תל אביב`);

    await picker.fill(tenant);
    await expect(apartmentChoices(picker)).toHaveText([`${street}, תל אביב · ${tenant}`]);
    await picker.press("Enter");
    await expectApartment(picker, ids[5]);
    await expect(page).toHaveURL(/\/tickets\/new$/);

    await picker.fill("אין רחוב כזה");
    await expect(apartmentChoices(picker)).toHaveCount(0);
    await expect(page.getByText("לא מצאנו דירה כזו.")).toBeVisible();
    await page.getByLabel("מה קרה?").focus();
    await expect(picker).toHaveValue(`${street}, תל אביב · ${tenant}`);

    await picker.fill("");
    await page.getByLabel("מה קרה?").focus();
    await expectApartment(picker, "");
  });
});

test("the open list is on top, inside the screen, and can be chosen from by hand", async ({ page }) => {
  await withLookalikes(async ({ ids }) => {
    for (const url of ["/tickets/new", "/tickets", "/ask"]) {
      await page.goto(url);
      await pickApartment(page.getByLabel("דירה", { exact: true }), ids[4]); // a real click: fails when something covers it
      // The whole list is in view: over the tab bar on a phone, and with no floating button on top of it.
      const picker = page.getByLabel("דירה", { exact: true });
      await picker.fill("תאומים");
      const list = page.getByRole("listbox");
      await expect(list).toBeVisible();
      await expect
        .poll(() =>
          list.evaluate((el) => {
            const r = el.getBoundingClientRect();
            const points = [r.top + 6, r.bottom - 6].flatMap((y) => [r.left + 12, r.right - 12].map((x) => [x, y]));
            return points.every(([x, y]) => el.contains(document.elementFromPoint(x, y)));
          }),
        )
        .toBe(true);
      await picker.press("Escape");
      expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
    }
  });
});
