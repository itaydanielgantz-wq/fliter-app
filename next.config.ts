import type { NextConfig } from "next";

// cacheComponents is off: every screen reads the Supabase session cookie, so pages are dynamic.
// Sent on every response. No script CSP (Next dev and its inline bootstrap scripts would need nonces);
// the CSP here only forbids framing, plugins and <base> hijacking. HSTS is ignored by browsers over plain http (local dev).
const SECURITY_HEADERS = [
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Content-Security-Policy", value: "frame-ancestors 'none'; object-src 'none'; base-uri 'self'" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  // Tal takes handover and fault photos with the phone camera, and speaks to the app (components/VoiceCommand.tsx).
  { key: "Permissions-Policy", value: "camera=(self), microphone=(self), geolocation=()" },
  { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" },
];

const nextConfig: NextConfig = {
  poweredByHeader: false,
  // The dev "N" badge covers the phone tab bar (bottom) or the top bar's bell (top). Errors still show in dev.
  devIndicators: false,
  // The reel (lib/reel/render.ts) runs ffmpeg and a native canvas, and reads its font, logo and music from disk.
  serverExternalPackages: ["@napi-rs/canvas", "ffmpeg-static"],
  outputFileTracingIncludes: { "/api/reels/[propertyId]": ["./node_modules/ffmpeg-static/ffmpeg*", "./assets/reel/**"] },
  async headers() {
    return [
      { source: "/:path*", headers: SECURITY_HEADERS },
      // The tenant link carries its secret in the path: never send it on as a Referer, and keep it out of search
      // engines. Listed after the global rule so its Referrer-Policy wins (the last matching key overrides).
      {
        source: "/t/:path*",
        headers: [
          { key: "Referrer-Policy", value: "no-referrer" },
          { key: "Permissions-Policy", value: "camera=(self), microphone=(), geolocation=()" }, // no voice there
          { key: "X-Robots-Tag", value: "noindex, nofollow" },
        ],
      },
      {
        source: "/muse/:path*",
        headers: [
          { key: "Referrer-Policy", value: "no-referrer" },
          { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
          { key: "X-Robots-Tag", value: "noindex, nofollow" },
        ],
      },
    ];
  },
  experimental: {
    // No file goes through a Server Action except the tenant link's photos (app/t/[token]/actions.ts), which the
    // browser shrinks first and keeps under MAX_TENANT_BODY_BYTES (lib/tenant/limits.ts). Contracts, staff photos
    // and documents go straight from the browser to storage. 4 MB stays under Vercel's ~4.5 MB request limit.
    serverActions: { bodySizeLimit: "4mb" },
    // proxy.ts runs on every request, so the proxy must buffer the same body size.
    proxyClientMaxBodySize: "4mb",
  },
};

export default nextConfig;
