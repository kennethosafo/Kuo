import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // This project lives inside the Kuo mobile app's repo, which has
  // its own lockfile — pin the workspace root explicitly so Turbopack
  // doesn't guess wrong (same fix web/next.config.ts already needed).
  turbopack: {
    root: __dirname,
  },
};

export default nextConfig;
