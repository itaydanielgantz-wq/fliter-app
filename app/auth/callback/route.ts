import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";

/**
 * The way back from Google, through Supabase. A Google account whose address is not one of our users' is refused by
 * Supabase itself (sign-ups are off) and comes back with error_code=signup_disabled.
 */
export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams;
  const back = (path: string) => NextResponse.redirect(new URL(path, request.nextUrl.origin));

  const code = params.get("code");
  if (code) {
    const { error } = await (await createClient()).auth.exchangeCodeForSession(code);
    return back(error ? "/login?problem=failed" : "/");
  }
  if (params.get("error_code") === "signup_disabled") return back("/login?problem=not-allowed");
  // "ביטול" on Google's screen also comes back with access_denied: no error to show.
  return back(params.get("error") === "access_denied" ? "/login" : "/login?problem=failed");
}
