import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // This project lives inside the Kuo mobile app's repo, which has
  // its own lockfile — pin the workspace root explicitly so Turbopack
  // doesn't guess wrong (it was inferring a lockfile even further up
  // the filesystem than that).
  turbopack: {
    root: __dirname,
  },
  images: {
    remotePatterns: [
      {
        protocol: "https",
        hostname: "gxxucajpkflaypbfzvhq.supabase.co",
        pathname: "/storage/v1/object/public/**",
      },
    ],
  },
};

export default nextConfig;
