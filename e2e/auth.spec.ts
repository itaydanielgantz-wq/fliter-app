import { expect, test } from "@playwright/test";
import { SEED_LEASES, SEED_USERS } from "../tests/fixtures/seed";
import { greetingFor, signInAs, signInWithEmailCode } from "./helpers/auth";

test("signed out, / goes to /login", async ({ page }) => {
  await page.goto("/");
  await expect(page).toHaveURL(/\/login$/);
  await expect(page.getByRole("heading", { name: "כניסה" })).toBeVisible();
});

test("/t/<seed token> is public and does not redirect", async ({ page }) => {
  const res = await page.goto(`/t/${SEED_LEASES.dizengoffActive.token}`);
  expect(res?.status()).toBeLessThan(400);
  await expect(page).toHaveURL(new RegExp(`/t/${SEED_LEASES.dizengoffActive.token}$`));
});

test("the seed user signs in with an email code and reaches /", async ({ page }, testInfo) => {
  // Desktop and mobile run in parallel: a second code request for the same email cancels the first,
  // so each project signs in as a different app user.
  const user = testInfo.project.name === "mobile" ? SEED_USERS.li : SEED_USERS.tal;
  await signInWithEmailCode(page, user.email);
  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByText(greetingFor(user.name))).toBeVisible();
  const menu = page.getByRole("navigation", { name: "תפריט ראשי" });
  // On the phone the four main screens are tabs and the other two are in "עוד"; every screen is one or two taps away.
  const direct =
    testInfo.project.name === "mobile"
      ? ["לוח בקרה", "דירות", "תקלות", "שאלה על חוזה"]
      : ["לוח בקרה", "דירות", "תקלות", "ספקים", "חוזה חדש", "שאלה על חוזה"];
  for (const item of direct) {
    await expect(menu.getByRole("link", { name: item, exact: true })).toBeVisible();
  }
  if (testInfo.project.name === "mobile") {
    await menu.getByRole("button", { name: "עוד" }).click();
    const sheet = page.getByRole("dialog", { name: "עוד" });
    for (const item of ["ספקים", "חוזה חדש"]) {
      await expect(sheet.getByRole("link", { name: item, exact: true })).toBeVisible();
    }
  }
});

test("a signed-in user who is not allowed sees אין לך גישה and can sign out", async ({ page }) => {
  await signInAs(page, "stranger");
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "אין לך גישה" })).toBeVisible();
  await page.getByRole("button", { name: "יציאה" }).click();
  await expect(page).toHaveURL(/\/login$/);
  await page.goto("/");
  await expect(page).toHaveURL(/\/login$/);
});

test("the password helper signs an app user in (used by later tests)", async ({ page }) => {
  await signInAs(page, "li");
  await page.goto("/");
  await expect(page.getByText(greetingFor(SEED_USERS.li.name))).toBeVisible();
});

test("an email that is not Tal's or Li's gets a Hebrew error and no code is sent", async ({ page }) => {
  await page.goto("/login");
  await page.getByLabel("אימייל").fill("nobody@fliter.test");
  await page.getByRole("button", { name: "שלחו לי קוד" }).click();
  await expect(page.locator("#login-error")).toHaveText("לא הצלחנו לשלוח קוד לכתובת הזאת. בדקו את הכתובת ונסו שוב.");
  await expect(page.getByLabel("קוד")).toHaveCount(0);
});
