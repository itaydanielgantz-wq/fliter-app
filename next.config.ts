import type { NextConfig } from "next";

// cacheComponents is off: every screen reads the Supabase session cookie, so pages are dynamic.
const nextConfig: NextConfig = {
  // The tenant link carries its secret in the path: never send it on as a Referer, and keep it out of search engines.
  async headers() {
    return [
      {
        source: "/t/:path*",
        headers: [
          { key: "Referrer-Policy", value: "no-referrer" },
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
