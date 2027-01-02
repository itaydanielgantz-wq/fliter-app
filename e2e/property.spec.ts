import path from "node:path";
import { expect, test, type Page } from "@playwright/test";
import { SEED_HERZL_DETAILS, SEED_LEASES, SEED_OWNERS, SEED_PROPERTIES, SEED_TENANTS, PRIVATE_BUCKET } from "../tests/fixtures/seed";
import { serviceClient } from "../tests/db/env";
import { daysBetween, todayInIsrael } from "../lib/leases/reminders";
import { signInAs } from "./helpers/auth";
import { BIALIK_LEASE_LOCK, ROW_COUNTS_LOCK, withLock } from "./helpers/lock";

const PHOTO = path.join(__dirname, "fixtures", "photo.jpg");

const tableRow = (page: Page, text: string) => page.getByRole("table").getByRole("row").filter({ hasText: text });

test.beforeEach(async ({ page }) => {
  await signInAs(page, "li");
});

test.describe("desktop (Li)", () => {
  test.skip(({ isMobile }) => isMobile, "Li's apartment list and card are tested at desktop size");

  test("the list shows the seed apartments and the status filter works", async ({ page }) =>
    withLock(BIALIK_LEASE_LOCK, async () => {
      await page.goto("/properties");
      await expect(page.getByRole("heading", { name: "דירות", level: 1 })).toBeVisible();
      for (const p of Object.values(SEED_PROPERTIES)) await expect(tableRow(page, p.address)).toBeVisible();
      await expect(tableRow(page, SEED_PROPERTIES.herzl.address).getByText("פנויה")).toBeVisible();
      await expect(tableRow(page, SEED_PROPERTIES.bialik.address).getByText("מושכרת")).toBeVisible();
      await expect(tableRow(page, SEED_PROPERTIES.bialik.address)).toContainText(SEED_TENANTS.roni.name);
      await expect(tableRow(page, SEED_PROPERTIES.bialik.address)).toContainText("החוזה מסתיים בעוד");

      const filters = page.getByRole("navigation", { name: "סינון דירות" });
      await filters.getByRole("link", { name: "פנויה", exact: true }).click();
      await expect(page).toHaveURL(/status=vacant/);
      await expect(tableRow(page, SEED_PROPERTIES.herzl.address)).toBeVisible();
      await expect(tableRow(page, SEED_PROPERTIES.bialik.address)).toHaveCount(0);
      await expect(tableRow(page, SEED_PROPERTIES.dizengoff.address)).toHaveCount(0);

      // Filters combine: פנויה + עם תזכורת shows nothing from the seed.
      await filters.getByRole("link", { name: "עם תזכורת", exact: true }).click();
      await expect(page).toHaveURL(/status=vacant&reminders=1/);
      await expect(tableRow(page, SEED_PROPERTIES.herzl.address)).toHaveCount(0);
      await filters.getByRole("link", { name: "הכל", exact: true }).click();
      await expect(page).toHaveURL(/\/properties\?reminders=1$/);
      await expect(tableRow(page, SEED_PROPERTIES.bialik.address)).toBeVisible();
      await expect(tableRow(page, SEED_PROPERTIES.dizengoff.address)).toHaveCount(0);
      await expect(tableRow(page, SEED_PROPERTIES.herzl.address)).toHaveCount(0);

      await tableRow(page, SEED_PROPERTIES.bialik.address).getByRole("link", { name: SEED_PROPERTIES.bialik.address }).click();
      await expect(page).toHaveURL(new RegExp(`/properties/${SEED_PROPERTIES.bialik.id}$`));
    }));

  test("city and street are two columns, and a press on a column title sorts by it", async ({ page }) => {
    await page.goto("/properties");
    const table = page.getByRole("table");
    const title = (name: string) => table.getByRole("columnheader", { name, exact: true });
    const column = async (n: number) => table.locator(`tbody tr td:nth-child(${n})`).allInnerTexts();
    const inOrder = (values: string[]) => [...values].sort(new Intl.Collator("he", { numeric: true }).compare);

    await expect(table.getByRole("columnheader")).toHaveText(["עיר", "רחוב", "בעל הדירה", "דיירים", "מצב", "תזכורות"]);
    await expect(title("עיר")).toHaveAttribute("aria-sort", "ascending");
    const bialik = tableRow(page, SEED_PROPERTIES.bialik.address);
    await expect(bialik.getByRole("cell").nth(0)).toHaveText(SEED_PROPERTIES.bialik.city);
    await expect(bialik.getByRole("cell").nth(1)).not.toContainText(SEED_PROPERTIES.bialik.city);

    await title("בעל הדירה").getByRole("link").click();
    await expect(title("בעל הדירה")).toHaveAttribute("aria-sort", "ascending");
    await expect(title("עיר")).not.toHaveAttribute("aria-sort");
    const owners = (await column(3)).filter((o) => o !== "לא ידוע");
    expect(owners).toEqual(inOrder(owners));
    await title("בעל הדירה").getByRole("link").click();
    await expect(title("בעל הדירה")).toHaveAttribute("aria-sort", "descending");

    await title("רחוב").getByRole("link").click();
    await expect(title("רחוב")).toHaveAttribute("aria-sort", "ascending");
    const streets = await column(2);
    expect(streets).toEqual(inOrder(streets));

    // The filters keep the chosen order.
    await page.getByRole("navigation", { name: "סינון דירות" }).getByRole("link", { name: "מושכרת", exact: true }).click();
    await expect(page).toHaveURL(/status=occupied/);
    await expect(title("רחוב")).toHaveAttribute("aria-sort", "ascending");
  });

  test("the bialik card: owner, tenant, lease, end90 reminder, guarantees, fault history", async ({ page }) =>
    withLock(BIALIK_LEASE_LOCK, async () => {
      const { data: lease } = await serviceClient().from("leases").select("end_date").eq("id", SEED_LEASES.bialikActive.id).single();
      const daysLeft = daysBetween(todayInIsrael(), lease!.end_date as string); // 75 in the seed

      await page.goto(`/properties/${SEED_PROPERTIES.bialik.id}`);
      await expect(page.getByRole("heading", { level: 1 })).toContainText(SEED_PROPERTIES.bialik.address);

      const reminders = page.getByRole("region", { name: "תזכורות" });
      await expect(reminders).toContainText(`החוזה מסתיים בעוד ${daysLeft} ימים`);
      await expect(reminders.getByText(/החוזה מסתיים/)).toHaveCount(1);
      await expect(reminders).not.toContainText("אופציה");

      const owner = page.getByRole("region", { name: "בעל הדירה" });
      await expect(owner).toContainText(SEED_OWNERS.levi.name);
      await expect(owner).toContainText(SEED_OWNERS.levi.phone);
      await expect(owner).toContainText("500");

      const tenantsCard = page.getByRole("region", { name: "דיירים" });
      await expect(tenantsCard).toContainText(SEED_TENANTS.roni.name);
      // Quick WhatsApp to the tenant: a wa.me link to the tenant's number, opened on Li's own phone.
      await expect(tenantsCard.getByRole("link", { name: `וואטסאפ ל${SEED_TENANTS.roni.name}` })).toHaveAttribute(
        "href",
        /^https:\/\/wa\.me\/972522345678\?text=/,
      );
      // The tenant link goes out by WhatsApp too, with the link inside the message.
      const send = page.getByRole("region", { name: "קישור לדייר" }).getByRole("link", { name: `שלח את הקישור בוואטסאפ ל${SEED_TENANTS.roni.name}` });
      await expect(send).toHaveAttribute("href", /^https:\/\/wa\.me\/972522345678\?text=/);
      expect(decodeURIComponent((await send.getAttribute("href"))!)).toContain(`/t/${SEED_LEASES.bialikActive.token}`);
      const leaseCard = page.getByRole("region", { name: "החוזה" });
      await expect(leaseCard).toContainText("5,800");

      const guarantees = page.getByRole("region", { name: "בטוחות" });
      await expect(guarantees).toContainText("ערבות בנקאית");
      await expect(guarantees).toContainText("17,400");

      const faults = page.getByRole("region", { name: "היסטוריית תקלות" });
      await expect(faults.getByRole("row").filter({ hasText: "שקע בסלון לא עובד" }).getByText("אצל ספק")).toBeVisible();
      await expect(faults.getByRole("row").filter({ hasText: "המזגן בחדר השינה מטפטף" }).getByText("נקבע מועד")).toBeVisible();
      await expect(faults.getByRole("link", { name: "פתח תקלה" }).first()).toHaveAttribute("href", /^\/tickets\//);

      await expect(page.getByText(/תקופת בדק/)).toHaveCount(0);
    }));

  test("the dizengoff card shows the bedek notice", async ({ page }) => {
    await page.goto(`/properties/${SEED_PROPERTIES.dizengoff.id}`);
    const notice = page.getByRole("note", { name: "תקופת בדק" });
    await expect(notice).toContainText("הדירה בתקופת בדק");
    await expect(notice).toContainText(SEED_PROPERTIES.dizengoff.bedekContractorName);
    await expect(page.getByRole("region", { name: "דיירים" })).toContainText(SEED_TENANTS.dana.name);
    // The ended lease's tenant is not a current tenant, but its closed fault is in the history.
    await expect(page.getByRole("region", { name: "דיירים" })).not.toContainText(SEED_TENANTS.gil.name);
    await expect(page.getByRole("region", { name: "היסטוריית תקלות" })).toContainText("תריס בחדר השינה תקוע");
  });

  test("the herzl card shows the apartment details from the sheet", async ({ page }) => {
    await page.goto(`/properties/${SEED_PROPERTIES.herzl.id}`);
    const details = page.getByRole("region", { name: "פרטי הדירה" });
    await expect(details).toContainText(`קומה${SEED_HERZL_DETAILS.floor}`);
    await expect(details).toContainText(`${SEED_HERZL_DETAILS.size_sqm} מ״ר`);
    await expect(details).toContainText(`חדרים${SEED_HERZL_DETAILS.rooms}`);
    await expect(details).toContainText("7,200 ₪");
    await expect(details).toContainText(SEED_HERZL_DETAILS.notes);
  });

  test("the vacant herzl card says there is no active lease", async ({ page }) => {
    await page.goto(`/properties/${SEED_PROPERTIES.herzl.id}`);
    await expect(page.getByText("אין חוזה פעיל לדירה הזו.")).toBeVisible();
  });

  test("צור קישור חדש replaces the tenant link (after a confirmation)", async ({ page }) =>
    withLock(BIALIK_LEASE_LOCK, async () => {
      const leaseId = SEED_LEASES.bialikActive.id;
      const seedToken = SEED_LEASES.bialikActive.token;
      try {
        await page.goto(`/properties/${SEED_PROPERTIES.bialik.id}`);
        const card = page.getByRole("region", { name: "קישור לדייר" });
        const link = card.getByTestId("tenant-link");
        await expect(link).toContainText(`/t/${seedToken}`);
        await expect(card.getByRole("button", { name: "העתק קישור" })).toBeVisible();

        await card.getByRole("button", { name: "צור קישור חדש" }).click();
        await expect(card).toContainText("הקישור הישן יפסיק לעבוד");
        await card.getByRole("button", { name: "ביטול" }).click();
        await expect(link).toContainText(`/t/${seedToken}`);

        await card.getByRole("button", { name: "צור קישור חדש" }).click();
        await card.getByRole("button", { name: "כן, צור קישור חדש" }).click();
        await expect(card).toContainText("נוצר קישור חדש");
        await expect(link).not.toContainText(seedToken);

        const { data } = await serviceClient().from("leases").select("token").eq("id", leaseId).single();
        expect(data!.token).not.toBe(seedToken);
        await expect(link).toContainText(`/t/${data!.token}`);
      } finally {
        const { error } = await serviceClient().from("leases").update({ token: seedToken }).eq("id", leaseId);
        if (error) throw new Error(`restoring the seed token failed: ${error.message}`);
      }
    }));

  test("פתח on a document redirects to a signed URL", async ({ page, request }) =>
    // It adds a lease_documents row for a moment: new-contract.spec counts those.
    withLock(BIALIK_LEASE_LOCK, () => withLock(ROW_COUNTS_LOCK, async () => {
      // Give bialik's lease a document for this test only.
      const svc = serviceClient();
      const objectPath = `contracts/e2e-property-${Date.now()}.pdf`;
      await svc.storage.from(PRIVATE_BUCKET).upload(objectPath, Buffer.from("%PDF-1.4\n%%EOF\n"), { contentType: "application/pdf" });
      const { data: doc, error } = await svc
        .from("lease_documents")
        .insert({ lease_id: SEED_LEASES.bialikActive.id, path: objectPath, kind: "contract" })
        .select("id")
        .single();
      if (error) throw new Error(error.message);
      try {
        await page.goto(`/properties/${SEED_PROPERTIES.bialik.id}`);
        const docs = page.getByRole("region", { name: "מסמכים" });
        const open = docs.getByRole("link", { name: "פתח" });
        await expect(open).toHaveAttribute("href", `/api/contract-file/${doc!.id}`);
        const res = await page.context().request.get(`/api/contract-file/${doc!.id}?page=2`, { maxRedirects: 0 });
        expect(res.status()).toBe(307);
        expect(res.headers().location).toMatch(/\/storage\/v1\/object\/sign\/private\/contracts\/.+token=.+#page=2$/);
        // Signed out: no file.
        const anon = await request.get(`/api/contract-file/${doc!.id}`, { maxRedirects: 0 });
        expect(anon.headers().location ?? "").not.toMatch(/storage/);
      } finally {
        await svc.from("lease_documents").delete().eq("id", doc!.id);
        await svc.storage.from(PRIVATE_BUCKET).remove([objectPath]);
      }
    })));
});

test.describe("mobile (Tal)", () => {
  test.skip(({ isMobile }) => !isMobile, "Tal's photo upload is tested at 375px");

  test("the apartment list can be sorted on the phone too", async ({ page }) => {
    await page.goto("/properties");
    const owner = page.getByRole("table").getByRole("link", { name: "בעל הדירה", exact: true });
    await expect(owner).toBeVisible();
    expect((await owner.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    await owner.click();
    await expect(page).toHaveURL(/sort=owner/);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
  });

  test("the WhatsApp buttons stay inside their cards, also with a long tenant name", async ({ page }) => {
    await page.goto("/properties/00000000-0000-4000-8000-0000000000c1");
    const buttons = page.locator(".btn-whatsapp");
    expect(await buttons.count()).toBeGreaterThan(0);
    for (const button of await buttons.all()) {
      const [b, card] = await button.evaluate((el) => [el, el.closest(".card")!].map((e) => e.getBoundingClientRect().toJSON()));
      expect(b.left).toBeGreaterThanOrEqual(card.left);
      expect(b.right).toBeLessThanOrEqual(card.right);
    }
  });

  test("upload a handover photo from the phone, and it appears on the card", async ({ page }) => {
    const propertyId = SEED_PROPERTIES.herzl.id;
    const svc = serviceClient();
    const { data: beforeRows } = await svc.from("property_photos").select("id").eq("property_id", propertyId);
    const beforeIds = new Set((beforeRows ?? []).map((r) => r.id as string));
    try {
      await page.goto(`/properties/${propertyId}`);
      const photos = page.getByRole("region", { name: "תמונות" });
      await expect(photos).toBeVisible();
      // Fits a 375px screen: no horizontal scroll.
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);

      const input = photos.getByLabel("צילום או בחירת תמונות");
      await expect(input).toHaveAttribute("accept", "image/*");
      // No `capture`: it would force the camera and block choosing several photos from the gallery.
      await expect(input).not.toHaveAttribute("capture");
      await photos.getByLabel("סוג התמונות").selectOption("handover");
      await input.setInputFiles(PHOTO);
      await photos.getByRole("button", { name: "העלאת התמונות" }).click();
      await expect(photos.getByText("התמונות נשמרו")).toBeVisible({ timeout: 15_000 });

      const { data: rows } = await svc.from("property_photos").select("id, path, kind").eq("property_id", propertyId);
      const added = (rows ?? []).filter((r) => !beforeIds.has(r.id as string));
      expect(added).toHaveLength(1);
      expect(added[0].kind).toBe("handover");
      expect(added[0].path).toMatch(new RegExp(`^photos/${propertyId}/[0-9a-f-]{36}\\.jpg$`));

      const img = photos.getByRole("img", { name: /תמונת מסירה/ });
      await expect(img).toHaveCount(1);
      await expect(img).toHaveAttribute("src", /\/storage\/v1\/object\/sign\/private\/photos\//);
      await expect.poll(() => img.evaluate((el: HTMLImageElement) => el.complete && el.naturalWidth)).toBeGreaterThan(0);
    } finally {
      const { data: rows } = await svc.from("property_photos").select("id, path").eq("property_id", propertyId);
      const added = (rows ?? []).filter((r) => !beforeIds.has(r.id as string));
      if (added.length) {
        await svc.storage.from(PRIVATE_BUCKET).remove(added.map((r) => r.path as string));
        await svc.from("property_photos").delete().in("id", added.map((r) => r.id as string));
      }
    }
  });
});

// Desktop and phone: the faults tile beside the reminders, and the way back up (Itay, 2.1.2027).
test("the faults tile shows open and total, jumps to the faults, and a button at the bottom goes back up", async ({ page }) =>
  withLock(BIALIK_LEASE_LOCK, async () => {
    const id = SEED_PROPERTIES.bialik.id;
    await page.goto(`/properties/${id}`);
    const tile = page.getByRole("link", { name: /תקלות פתוחות/ });
    const reminders = page.getByRole("region", { name: "תזכורות" });

    // Another spec may open or close a fault on this apartment: compare with the database until they agree.
    await expect(async () => {
      const { data } = await serviceClient().from("tickets").select("status").eq("property_id", id);
      await page.reload();
      const open = data!.filter((t) => t.status !== "closed").length;
      await expect(tile).toContainText(new RegExp(`תקלות פתוחות\\s*${open}\\s*סה״כ תקלות\\s*${data!.length}$`), { timeout: 1000 });
    }).toPass();

    const [a, b] = [(await reminders.boundingBox())!, (await tile.boundingBox())!];
    expect(Math.abs(a.width - b.width)).toBeLessThanOrEqual(1);
    expect(Math.abs(a.height - b.height)).toBeLessThanOrEqual(1);
    expect(Math.abs(a.y - b.y)).toBeLessThanOrEqual(1);
    // A long reminder stays inside its own tile, also on half a phone.
    const pill = (await reminders.locator(".status").first().boundingBox())!;
    expect(pill.x).toBeGreaterThanOrEqual(a.x);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);

    const title = page.getByRole("heading", { level: 1 });
    const faults = page.getByRole("heading", { name: "היסטוריית תקלות" });
    await expect(title).toBeInViewport();
    const startY = (await title.boundingBox())!.y;
    await expect(faults).not.toBeInViewport();
    await tile.click();
    await expect(faults).toBeInViewport();
    await expect(title).not.toBeInViewport();

    await page.getByRole("link", { name: "חזרה לתחילת העמוד" }).click();
    await expect(title).toBeInViewport();
    expect(Math.abs((await title.boundingBox())!.y - startY)).toBeLessThanOrEqual(1);
  }));

test("an apartment with no faults shows zeros in the tile", async ({ page }) => {
  const svc = serviceClient();
  const { data: p, error } = await svc.from("properties").insert({ address: `רחוב בלי תקלות ${Date.now()}`, city: "חיפה" }).select("id").single();
  if (error) throw new Error(error.message);
  try {
    await page.goto(`/properties/${p.id}`);
    await expect(page.getByRole("link", { name: /תקלות פתוחות/ })).toContainText(/תקלות פתוחות\s*0\s*סה״כ תקלות\s*0$/);
  } finally {
    await svc.from("properties").delete().eq("id", p.id);
  }
});
