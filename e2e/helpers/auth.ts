// Sign-in helpers for e2e tests.
//
// signInAs(page, who): fast path. Signs in with the seed password in Node, using @supabase/ssr with an
// in-memory cookie jar so the cookies have exactly the name, encoding and chunking the app reads, then
// puts those cookies into the browser context. Use it in every test that only needs "a signed-in user".
//
// signInWithEmailCode(page, email): the real flow Tal and Li use. Opens /login, asks for a code,
// reads the code from local Supabase's mail catcher (Mailpit) and enters it.
// Two OTP requests for the same email invalidate each other, so parallel tests must use different emails.
import { execSync } from "node:child_process";
import { expect, test, type Page } from "@playwright/test";
import { createServerClient } from "@supabase/ssr";
import { SEED_USERS } from "../../tests/fixtures/seed";
import { localSupabaseEnv } from "../../tests/db/env";

export type SeedUserKey = keyof typeof SEED_USERS;

let mailpitUrlCache: string | undefined;

/** Mailpit (local mail catcher) base URL: MAILPIT_URL env, else `supabase status`, else the default port. */
export function mailpitUrl(): string {
  if (mailpitUrlCache) return mailpitUrlCache;
  if (process.env.MAILPIT_URL) return (mailpitUrlCache = process.env.MAILPIT_URL);
  try {
    const out = execSync("npx supabase status -o env", { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] });
    const m = out.match(/^(?:MAILPIT_URL|INBUCKET_URL)="?([^"\n]+)"?$/m);
    if (m) return (mailpitUrlCache = m[1]);
  } catch {
    // fall through to the default
  }
  return (mailpitUrlCache = "http://127.0.0.1:54324");
}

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

type MailpitSummary = { ID: string; Created: string; To: { Address: string }[] };

/** Waits for a sign-in email to `email` that arrived after `since`, and returns its 6-digit code. */
export async function readEmailCode(email: string, since: Date, timeoutMs = 15_000): Promise<string> {
  const base = mailpitUrl();
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const res = await fetch(`${base}/api/v1/search?query=${encodeURIComponent(`to:"${email}"`)}&limit=5`);
    if (res.ok) {
      const body = (await res.json()) as { messages: MailpitSummary[] };
      const fresh = body.messages.find((m) => new Date(m.Created).getTime() >= since.getTime() - 1000);
      if (fresh) {
        const msg = (await (await fetch(`${base}/api/v1/message/${fresh.ID}`)).json()) as { Text: string; HTML: string };
        const code = `${msg.Text}\n${msg.HTML}`.match(/(?<!\d)(\d{6})(?!\d)/);
        if (code) return code[1];
        throw new Error(`Sign-in email to ${email} has no 6-digit code. Text: ${msg.Text}`);
      }
    }
    await new Promise((r) => setTimeout(r, 300));
  }
  throw new Error(`No sign-in email to ${email} arrived in ${timeoutMs}ms (Mailpit at ${base})`);
}

/** The real sign-in flow: /login → email → "שלחו לי קוד" → code from Mailpit → "כניסה". */
export async function signInWithEmailCode(page: Page, email: string): Promise<void> {
  await page.goto("/login");
  await page.getByLabel("אימייל").fill(email);
  const since = new Date();
  await page.getByRole("button", { name: "שלחו לי קוד" }).click();
  const codeField = page.getByLabel("קוד");
  await expect(codeField).toBeVisible();
  const code = await readEmailCode(email, since);
  await codeField.fill(code);
  await page.getByRole("button", { name: "כניסה" }).click();
}

/** The top bar's greeting for a signed-in app user ("בוקר טוב, לי" etc., by the hour in Israel). */
export function greetingFor(name: string): RegExp {
  return new RegExp(`^(בוקר טוב|צהריים טובים|ערב טוב), ${name}$`);
}
