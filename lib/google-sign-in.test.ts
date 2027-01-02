import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { googleSignInOn } from "./google-sign-in";

const reply = (body: unknown, status = 200) => vi.stubGlobal("fetch", vi.fn(async () => Response.json(body, { status })));

describe("googleSignInOn", () => {
  beforeEach(() => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://db.example");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "anon");
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  it("is on only when Supabase says Google is on", async () => {
    reply({ external: { google: true, email: true } });
    expect(await googleSignInOn()).toBe(true);
    reply({ external: { google: false, email: true } });
    expect(await googleSignInOn()).toBe(false);
  });

  it("falls back to the password form when the settings can't be read", async () => {
    reply({ message: "down" }, 500);
    expect(await googleSignInOn()).toBe(false);
    vi.stubGlobal("fetch", vi.fn(async () => Promise.reject(new Error("offline"))));
    expect(await googleSignInOn()).toBe(false);
  });
});
