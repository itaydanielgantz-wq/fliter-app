// Sign-in helpers for e2e tests.
//
// signInAs(page, who): fast path. Signs in with the seed password in Node, using @supabase/ssr with an
// in-memory cookie jar so the cookies have exactly the name, encoding and chunking the app reads, then
// puts those cookies into the browser context. Use it in every test that only needs "a signed-in user".
//
// signInWithPassword(page, username, password): the real form Tal and Li use on /login.
import { test, type Page } from "@playwright/test";
import { createServerClient } from "@supabase/ssr";
import { SEED_USERS } from "../../tests/fixtures/seed";
import { localSupabaseEnv } from "../../tests/db/env";

export type SeedUserKey = keyof typeof SEED_USERS;

/** Signs the browser context in as a seed user (password sign-in, cookies set directly). */
export async function signInAs(page: Page, who: SeedUserKey): Promise<void> {
  const user = SEED_USERS[who];
  const env = localSupabaseEnv();
  const jar = new Map<string, string>();
  const supabase = createServerClient(env.url, env.anonKey, {
    cookies: {
      getAll: () => [...jar].map(([name, value]) => ({ name, value })),
      setAll: (cookies) => {
        for (const { name, value } of cookies) {
          if (value) jar.set(name, value);
          else jar.delete(name);
        }
      },
    },
  });
  const { error } = await supabase.auth.signInWithPassword({ email: user.email, password: user.password });
  if (error) throw new Error(`signInAs(${who}) failed: ${error.message}`);
  if (jar.size === 0) throw new Error(`signInAs(${who}): no auth cookies were written`);

  const origin = (test.info().project.use.baseURL ?? "http://localhost:3100").replace(/\/$/, "");
  await page.context().addCookies(
    [...jar].map(([name, value]) => ({ name, value, url: origin, sameSite: "Lax" as const })),
  );
}

/** The real sign-in: /login, username and password, "כניסה". */
export async function signInWithPassword(page: Page, username: string, password: string): Promise<void> {
  await page.goto("/login");
  await page.getByLabel("שם משתמש").fill(username);
  await page.getByLabel("סיסמה").fill(password);
  await page.getByRole("button", { name: "כניסה" }).click();
}

/** The top bar's greeting for a signed-in app user ("בוקר טוב, לי" etc., by the hour in Israel). */
export function greetingFor(name: string): RegExp {
  return new RegExp(`^(בוקר טוב|צהריים טובים|ערב טוב), ${name}$`);
}
