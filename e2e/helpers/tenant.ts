import type { Page } from "@playwright/test";
import { SEED_LEASES, SEED_TENANTS } from "../../tests/fixtures/seed";

/** Opens a tenant link and gets past its first screen with a tenant's phone number. */
export async function openTenantLink(
  page: Page,
  token: string = SEED_LEASES.dizengoffActive.token,
  phone: string = SEED_TENANTS.dana.phone,
): Promise<void> {
  await page.goto(`/t/${token}`);
  await page.getByLabel("מספר הטלפון שלכם").fill(phone);
  await page.getByRole("button", { name: "כניסה" }).click();
  await page.getByRole("region", { name: "פתיחת תקלה" }).waitFor();
}
