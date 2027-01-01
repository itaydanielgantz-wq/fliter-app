import type { Page } from "@playwright/test";
import { SEED_LEASES, SEED_TENANTS } from "../../tests/fixtures/seed";

/** The code every test tenant uses. Not part of a seed phone, and not a run of digits. */
export const TENANT_CODE = "482915";

/** Opens a tenant link and goes in with a tenant's phone and code. The first time for that tenant, it chooses the code. */
export async function openTenantLink(
  page: Page,
  token: string = SEED_LEASES.dizengoffActive.token,
  phone: string = SEED_TENANTS.dana.phone,
): Promise<void> {
  await page.goto(`/t/${token}`);
  await page.getByLabel("מספר הטלפון שלכם").fill(phone);
  await page.getByRole("button", { name: "המשך" }).click();
  const first = page.getByRole("heading", { name: "בחירת קוד קבוע" });
  await first.or(page.getByRole("heading", { name: "הקוד שלכם" })).waitFor();
  if (await first.isVisible()) {
    await page.getByLabel("קוד חדש").fill(TENANT_CODE);
    await page.getByLabel("הקוד שוב").fill(TENANT_CODE);
    await page.getByRole("button", { name: "שמירת הקוד וכניסה" }).click();
  } else {
    await page.getByLabel("קוד אישי").fill(TENANT_CODE);
    await page.getByRole("button", { name: "כניסה" }).click();
  }
  await page.getByRole("region", { name: "פתיחת תקלה" }).waitFor();
}
