import { expect, test, type Page } from "@playwright/test";
import { SEED_PROPERTIES, SEED_TENANTS, SEED_VENDORS } from "../tests/fixtures/seed";
import { signInAs } from "./helpers/auth";

// The top bar's search (every staff page) and its /search results page, on the seed data.

const group = (page: Page, name: string) => page.getByRole("region", { name, exact: true });

async function search(page: Page, text: string) {
  const box = page.getByRole("search").getByRole("searchbox", { name: "חיפוש דירה, דייר או ספק" });
  await box.fill(text);
  await page.getByRole("search").getByRole("button", { name: "חיפוש" }).click();
  await expect(page).toHaveURL(new RegExp(`/search\\?q=${encodeURIComponent(text).replace(/%20/g, "\\+")}$`));
}

test.beforeEach(async ({ page, isMobile }) => {
  test.skip(isMobile, "search is checked on desktop");
  await signInAs(page, "li");
});

test("searching ביאליק finds the bialik apartment", async ({ page }) => {
  await page.goto("/tickets");
  await search(page, "ביאליק");
  await expect(page.getByRole("heading", { name: "חיפוש", level: 1 })).toBeVisible();
  const apartments = group(page, "דירות");
  const link = apartments.getByRole("link").filter({ hasText: SEED_PROPERTIES.bialik.address });
  await expect(link).toHaveAttribute("href", `/properties/${SEED_PROPERTIES.bialik.id}`);
  await expect(apartments).toContainText(SEED_PROPERTIES.bialik.city);
  await expect(apartments.getByRole("link").filter({ hasText: SEED_PROPERTIES.dizengoff.address })).toHaveCount(0);
  await expect(page.getByRole("search").getByRole("searchbox")).toHaveValue("ביאליק");
  await link.click();
  await expect(page).toHaveURL(new RegExp(`/properties/${SEED_PROPERTIES.bialik.id}$`));
});

test("searching a tenant's name finds their apartment", async ({ page }) => {
  await page.goto("/");
  await search(page, SEED_TENANTS.roni.name);
  const tenants = group(page, "דיירים");
  const row = tenants.getByRole("listitem").filter({ hasText: SEED_TENANTS.roni.name });
  await expect(row).toHaveCount(1);
  await expect(row).toContainText(SEED_TENANTS.roni.phone);
  await expect(row.getByRole("link")).toHaveAttribute("href", `/properties/${SEED_PROPERTIES.bialik.id}`);
  await expect(row.getByRole("link")).toContainText(SEED_PROPERTIES.bialik.address);
});

test("searching יוסי finds the vendor, and nothing matches a literal %", async ({ page }) => {
  await page.goto("/");
  await search(page, "יוסי");
  const vendors = group(page, "ספקים");
  const row = vendors.getByRole("listitem").filter({ hasText: SEED_VENDORS.yossi.name });
  await expect(row).toHaveCount(1);
  await expect(row).toContainText(SEED_VENDORS.yossi.phone);
  await expect(row.getByRole("link", { name: SEED_VENDORS.yossi.trades[0] })).toHaveAttribute(
    "href",
    `/vendors?trade=${encodeURIComponent(SEED_VENDORS.yossi.trades[0])}`,
  );

  // A wildcard typed by the user is matched literally, not as "everything".
  await page.goto(`/search?q=${encodeURIComponent("%")}`);
  await expect(page.getByText("לא נמצאו תוצאות")).toBeVisible();
  await expect(group(page, "דירות")).toHaveCount(0);
});
