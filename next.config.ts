import type { NextConfig } from "next";

// cacheComponents is off: every screen reads the Supabase session cookie, so pages are dynamic.
const nextConfig: NextConfig = {
  experimental: {
    // "חוזה חדש" uploads several contracts (PDFs, phone photos) in one Server Action.
    // Each file is capped at 20 MB in app/contracts/new/actions.ts; up to 10 files at once is enforced there too.
    serverActions: { bodySizeLimit: "60mb" },
    // proxy.ts runs on every request, so the proxy must buffer the same body size.
    proxyClientMaxBodySize: "60mb",
  },
};

export default nextConfig;
