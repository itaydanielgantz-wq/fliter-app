import "server-only";
import { supabaseAnonKey, supabaseUrl } from "@/lib/supabase/env";

/**
 * Whether staff sign in with Google (Itay, 2.1.2027). The switch is the Google provider in Supabase itself: once it is
 * on, /login offers only Google; until then, or after it is turned off, the username and password form is there.
 * Read at most once a minute. When it can't be read, the password form shows, so nobody faces an empty page.
 */
export async function googleSignInOn(): Promise<boolean> {
  try {
    const res = await fetch(`${supabaseUrl()}/auth/v1/settings`, {
      headers: { apikey: supabaseAnonKey() },
      next: { revalidate: 60 },
      signal: AbortSignal.timeout(3000),
    });
    if (!res.ok) return false;
    const settings = (await res.json()) as { external?: { google?: boolean } };
    return settings.external?.google === true;
  } catch {
    return false;
  }
}
