// The service-role client for scripts: local Supabase, or SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY when both are set.
// A hosted database is refused unless the command has --allow-remote (only after Itay's yes).
import { execSync } from "node:child_process";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

export function serviceClient(allowRemote: boolean): { client: SupabaseClient; url: string } {
  let url = process.env.SUPABASE_URL;
  let key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (Boolean(url) !== Boolean(key)) throw new Error("Set both SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY, or neither.");
  if (!url || !key) {
    const out = execSync("npx supabase status -o env", { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
    const vars = Object.fromEntries([...out.matchAll(/^([A-Z0-9_]+)="?(.*?)"?\r?$/gm)].map((m) => [m[1], m[2]]));
    url = vars.API_URL;
    key = vars.SERVICE_ROLE_KEY ?? vars.SECRET_KEY;
  }
  if (!url || !key) throw new Error("No Supabase URL and service key.");
  const host = new URL(url).hostname;
  if (host !== "127.0.0.1" && host !== "localhost" && !allowRemote) {
    throw new Error(`${host} is not local. Add --allow-remote only after Itay's yes.`);
  }
  return { client: createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } }), url };
}
