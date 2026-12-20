// Local Supabase URL and keys for DB tests.
// Uses SUPABASE_URL / SUPABASE_ANON_KEY / SUPABASE_SERVICE_ROLE_KEY from the environment when set,
// otherwise runs `npx supabase status -o env` (local Supabase must be running: `npx supabase start`).
import { execSync } from "node:child_process";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

export type LocalSupabaseEnv = { url: string; anonKey: string; serviceRoleKey: string };

let cached: LocalSupabaseEnv | undefined;

function parseEnv(output: string): Record<string, string> {
  const vars: Record<string, string> = {};
  for (const line of output.split("\n")) {
    const m = line.match(/^([A-Z0-9_]+)=(.*)$/);
    if (m) vars[m[1]] = m[2].replace(/^"(.*)"$/, "$1");
  }
  return vars;
}

export function localSupabaseEnv(): LocalSupabaseEnv {
  if (cached) return cached;
  const { SUPABASE_URL, SUPABASE_ANON_KEY, SUPABASE_SERVICE_ROLE_KEY } = process.env;
  if (SUPABASE_URL && SUPABASE_ANON_KEY && SUPABASE_SERVICE_ROLE_KEY) {
    cached = { url: SUPABASE_URL, anonKey: SUPABASE_ANON_KEY, serviceRoleKey: SUPABASE_SERVICE_ROLE_KEY };
    return cached;
  }
  let output: string;
  try {
    output = execSync("npx supabase status -o env", { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
  } catch (e) {
    throw new Error(
      "Local Supabase is not running. Start it with `npx supabase start` (DB tests need it).\n" + String(e),
    );
  }
  const v = parseEnv(output);
  const url = v.API_URL;
  const anonKey = v.ANON_KEY ?? v.PUBLISHABLE_KEY;
  const serviceRoleKey = v.SERVICE_ROLE_KEY ?? v.SECRET_KEY;
  if (!url || !anonKey || !serviceRoleKey) {
    throw new Error("Could not read API_URL / ANON_KEY / SERVICE_ROLE_KEY from `npx supabase status -o env`.");
  }
  cached = { url, anonKey, serviceRoleKey };
  return cached;
}

const noSession = { auth: { persistSession: false, autoRefreshToken: false } } as const;

export function anonClient(): SupabaseClient {
  const env = localSupabaseEnv();
  return createClient(env.url, env.anonKey, noSession);
}

export function serviceClient(): SupabaseClient {
  const env = localSupabaseEnv();
  return createClient(env.url, env.serviceRoleKey, noSession);
}

/** A client signed in with email + password (seed users have known passwords). */
export async function signedInClient(email: string, password: string): Promise<SupabaseClient> {
  const client = anonClient();
  const { error } = await client.auth.signInWithPassword({ email, password });
  if (error) throw new Error(`Sign-in failed for ${email}: ${error.message}`);
  return client;
}
