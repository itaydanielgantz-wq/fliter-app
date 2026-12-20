// Hardening checks against local Supabase (migration 0003 and supabase/config.jsonc).
// Needs: `npx supabase start` and `npx supabase db reset`.
import { describe, expect, it } from "vitest";
import { anonClient } from "./env";
import { SEED_USERS } from "../fixtures/seed";

describe("auth", () => {
  it("nobody can sign up with the anon key (staff users are created by an admin)", async () => {
    const email = `signup-probe-${Date.now()}@fliter.test`;
    const { data, error } = await anonClient().auth.signUp({ email, password: "probe-password-123" });
    expect(error).not.toBeNull();
    expect(data.user).toBeNull();
  });

  it("an existing user can still ask for a sign-in code (shouldCreateUser: false)", async () => {
    const { error } = await anonClient().auth.signInWithOtp({
      email: SEED_USERS.li.email,
      options: { shouldCreateUser: false },
    });
    expect(error).toBeNull();
  });
});
