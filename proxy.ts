// Next.js 16 renamed `middleware.ts` to `proxy.ts` (see node_modules/next/dist/docs/.../file-conventions/proxy.md).
// Refreshes the Supabase session cookie on every request and sends signed-out visitors to /login.
// Public: /login, the way back from Google (/auth/callback), the tenant link /t/*, the Muse link /muse/*, a fault's photos /f/*, and static assets (excluded by the matcher).
import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

function isPublic(pathname: string): boolean {
  return pathname === "/login" || pathname === "/auth/callback" || pathname.startsWith("/t/") || pathname.startsWith("/muse/") || pathname.startsWith("/f/");
}

export async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  // Tenants, vendors and Tal's Muse have no session: their links never touch auth.
  if (pathname.startsWith("/t/") || pathname.startsWith("/muse/") || pathname.startsWith("/f/")) return NextResponse.next();

  let response = NextResponse.next({ request });
  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet, headers) {
          for (const { name, value } of cookiesToSet) request.cookies.set(name, value);
          response = NextResponse.next({ request });
          for (const { name, value, options } of cookiesToSet) response.cookies.set(name, value, options);
          for (const [key, value] of Object.entries(headers)) response.headers.set(key, value);
        },
      },
    },
  );

  // Verifies the JWT (and refreshes it when needed). Do not put code between createServerClient and this call.
  const { data } = await supabase.auth.getClaims();
  const signedIn = Boolean(data?.claims?.sub);

  // The export (a download) and the contract reads (called with fetch) check the session themselves and answer
  // 401: signed-out callers get that, not a redirect to the login page. The backup has no session: it checks its token.
  const answers401 =
    pathname === "/api/export" || pathname === "/api/backup" || pathname.startsWith("/api/contracts/") || pathname.startsWith("/api/reels/");
  if (!signedIn && !isPublic(pathname) && !answers401) {
    const redirect = NextResponse.redirect(new URL("/login", request.url));
    for (const cookie of response.cookies.getAll()) redirect.cookies.set(cookie);
    return redirect;
  }
  return response;
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|manifest.webmanifest|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico|txt|woff2?)$).*)",
  ],
};
