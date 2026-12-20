import type { NextConfig } from "next";

// cacheComponents is off: every screen reads the Supabase session cookie, so pages are dynamic.
const nextConfig: NextConfig = {};

export default nextConfig;
