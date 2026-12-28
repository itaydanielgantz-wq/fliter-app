import { defineConfig, devices } from "@playwright/test";
import { localSupabaseEnv } from "./tests/db/env";

const PORT = 3100;
const baseURL = `http://localhost:${PORT}`;

// e2e always runs against local Supabase: pass its URL and keys to the dev server explicitly
// (they win over .env.local, which Next reads only for variables not already set).
// If local Supabase is not running, fall back to whatever .env.local has.
function supabaseEnvForWebServer(): Record<string, string> {
  try {
    const env = localSupabaseEnv();
    return {
      NEXT_PUBLIC_SUPABASE_URL: env.url,
      NEXT_PUBLIC_SUPABASE_ANON_KEY: env.anonKey,
      SUPABASE_SERVICE_ROLE_KEY: env.serviceRoleKey,
    };
  } catch {
    return {};
  }
}

export default defineConfig({
  testDir: "e2e",
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  workers: 2,
  reporter: "list",
  use: {
    baseURL,
    channel: "chrome",
    // No WebGL, so the liquid glass (components/Glass.tsx) stays off: in software it takes seconds per page. e2e/glass.spec.ts turns it on.
    launchOptions: { args: ["--disable-webgl", "--disable-webgl2"] },
    locale: "he-IL",
    // The entry animation (.reveal) moves cards for ~1s after load; tests that measure layout run with it off.
    // e2e/home.spec.ts checks the animation itself in a context with motion on.
    reducedMotion: "reduce",
    trace: "retain-on-failure",
  },
  projects: [
    {
      name: "desktop",
      use: {
        ...devices["Desktop Chrome"],
        channel: "chrome",
        viewport: { width: 1280, height: 800 },
      },
    },
    {
      name: "mobile",
      use: {
        channel: "chrome",
        viewport: { width: 375, height: 812 },
        isMobile: true,
        hasTouch: true,
        deviceScaleFactor: 2,
      },
    },
  ],
  webServer: {
    command: `npx next dev --port ${PORT}`,
    port: PORT,
    reuseExistingServer: true,
    timeout: 180_000,
    env: { ...supabaseEnvForWebServer(), AI_MOCK: process.env.AI_MOCK ?? "1" },
  },
});
