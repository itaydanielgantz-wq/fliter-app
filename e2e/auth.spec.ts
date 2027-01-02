import { expect, test } from "@playwright/test";
import { SEED_LEASES, SEED_USERS } from "../tests/fixtures/seed";
import { serviceClient } from "../tests/db/env";
import { usernameToEmail } from "../lib/username";
import { greetingFor, signInAs, signInWithPassword } from "./helpers/auth";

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

test("Tal and Li sign in with a username and password and reach /", async ({ page }, testInfo) => {
  const user = testInfo.project.name === "mobile" ? SEED_USERS.tal : SEED_USERS.li;
  await signInWithPassword(page, user === SEED_USERS.tal ? "tal" : "Li ", user.password);
  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByText(greetingFor(user.name))).toBeVisible();
  const menu = page.getByRole("navigation", { name: "תפריט ראשי" });
  // On the phone the four main screens are tabs and the other two are in "עוד"; every screen is one or two taps away.
  const direct =
    testInfo.project.name === "mobile"
      ? ["לוח בקרה", "דירות", "תקלות", "שאלה על חוזה"]
      : ["לוח בקרה", "דירות", "תקלות", "ספקים", "חוזה שכירות חדש", "שאלה על חוזה"];
  for (const item of direct) {
    await expect(menu.getByRole("link", { name: item, exact: true })).toBeVisible();
  }
  if (testInfo.project.name === "mobile") {
    await menu.getByRole("button", { name: "עוד", exact: true }).click();
    const sheet = page.getByRole("dialog", { name: "עוד" });
    for (const item of ["ספקים", "חוזה שכירות חדש"]) {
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

test("a wrong password and an unknown username get the same Hebrew message", async ({ page }) => {
  for (const [name, password] of [["li", "not-the-password"], ["nobody", "not-the-password"], ["li@fliter.co.il", "x"]]) {
    await signInWithPassword(page, name, password);
    await expect(page.locator("#login-error")).toHaveText("שם המשתמש או הסיסמה לא נכונים.");
    await expect(page).toHaveURL(/\/login$/);
  }
});

test("coming back from Google without access explains why, and the address of the message can't be made up", async ({ page }) => {
  await page.goto("/auth/callback?error=access_denied&error_code=signup_disabled&error_description=Signups+not+allowed");
  await expect(page).toHaveURL(/\/login\?problem=not-allowed$/);
  await expect(page.getByRole("main").getByRole("alert")).toHaveText("לחשבון הגוגל הזה אין גישה לפליטר. נסו שוב ובחרו את החשבון שמסרתם לנו.");
  await page.goto("/auth/callback?code=made-up");
  await expect(page.getByRole("main").getByRole("alert")).toHaveText("לא הצלחנו להתחבר עם גוגל. נסו שוב.");
  await page.goto("/auth/callback?error=access_denied");
  await expect(page).toHaveURL(/\/login$/);
  await page.goto("/login?problem=toString");
  await expect(page.getByRole("main").getByRole("alert")).toHaveCount(0);
});

test("a user changes the password: the old one stops working and the new one signs in", async ({ page }, testInfo) => {
  // Its own user, so the seed passwords the other tests use stay as they are.
  const username = `pw-${testInfo.project.name}-${Date.now()}`;
  const admin = serviceClient();
  const { data, error } = await admin.auth.admin.createUser({
    email: usernameToEmail(username)!,
    password: "first-password-1",
    email_confirm: true,
  });
  expect(error).toBeNull();
  const id = data.user!.id;
  await admin.from("app_users").insert({ user_id: id, name: "בדיקה", role: "li" });
  try {
    await signInWithPassword(page, username, "first-password-1");
    await expect(page.getByText(greetingFor("בדיקה"))).toBeVisible();
    if (testInfo.project.name === "mobile") await page.getByRole("button", { name: "עוד", exact: true }).click();
    await page.getByRole("link", { name: "החלפת סיסמה" }).click();
    await expect(page.getByRole("heading", { name: "החלפת סיסמה" })).toBeVisible();

    const change = async (current: string) => {
      await page.getByLabel("סיסמה נוכחית").fill(current);
      await page.getByLabel("סיסמה חדשה", { exact: true }).fill("second-password-2");
      await page.getByLabel("הסיסמה החדשה שוב").fill("second-password-2");
      await page.getByRole("button", { name: "שמירת הסיסמה" }).click();
    };
    await change("wrong-password");
    await expect(page.getByText("הסיסמה הנוכחית לא נכונה.")).toBeVisible();
    await change("first-password-1");
    await expect(page.getByText("הסיסמה הוחלפה.")).toBeVisible();

    await page.context().clearCookies();
    await signInWithPassword(page, username, "first-password-1");
    await expect(page.locator("#login-error")).toBeVisible();
    await signInWithPassword(page, username, "second-password-2");
    await expect(page.getByText(greetingFor("בדיקה"))).toBeVisible();
  } finally {
    await admin.auth.admin.deleteUser(id);
  }
});

test("the app installs to the home screen, and the tenant link does not offer the staff app", async ({ page, request }) => {
  await page.goto("/login");
  await expect(page.locator('link[rel="manifest"]')).toHaveAttribute("href", "/manifest.webmanifest");
  await expect(page.locator('link[rel="apple-touch-icon"]')).toHaveAttribute("href", "/brand/apple-touch-icon.png");
  const manifest = await (await request.get("/manifest.webmanifest")).json();
  expect(manifest.display).toBe("standalone");
  for (const icon of manifest.icons) expect((await request.get(icon.src)).headers()["content-type"]).toBe("image/png");

  await page.goto(`/t/${SEED_LEASES.dizengoffActive.token}`);
  await expect(page.locator('link[rel="manifest"]')).toHaveCount(0);
  await expect(page.locator('meta[name$="web-app-capable"]')).toHaveCount(0);
});
