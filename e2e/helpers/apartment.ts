// The apartment picker (components/ApartmentPicker.tsx) in e2e tests: `picker` is its field, by label.
import { expect, type Locator } from "@playwright/test";

const around = (picker: Locator) => picker.locator("xpath=..");

/** The open list's options. */
export const apartmentChoices = (picker: Locator) => around(picker).getByRole("option");

/** Opens the list and taps the apartment (or "new") with this id. */
export async function pickApartment(picker: Locator, id: string): Promise<void> {
  // Right after a load the page may not listen yet.
  await expect(async () => {
    await picker.click();
    await expect(around(picker).getByRole("listbox")).toBeVisible({ timeout: 1_000 });
  }).toPass({ timeout: 15_000 });
  await around(picker).locator(`[role="option"][data-value="${id}"]`).click();
  await expectApartment(picker, id);
}

/** The id that is chosen now, "" for none. */
export async function expectApartment(picker: Locator, id: string): Promise<void> {
  await expect(around(picker).locator('input[type="hidden"]')).toHaveValue(id);
}
