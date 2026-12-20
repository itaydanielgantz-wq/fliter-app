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
    // "חוזה חדש" uploads several contracts (PDFs, phone photos) in one Server Action.
    // Each file is capped at 20 MB in app/contracts/new/actions.ts; up to 10 files at once is enforced there too.
    serverActions: { bodySizeLimit: "60mb" },
    // proxy.ts runs on every request, so the proxy must buffer the same body size.
    proxyClientMaxBodySize: "60mb",
  },
};

export default nextConfig;
