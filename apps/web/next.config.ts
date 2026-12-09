import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  transpilePackages: [
    "@knabjam/api-client",
    "@knabjam/config",
    "@knabjam/core",
    "@knabjam/db",
    "@knabjam/ui",
  ],
  async headers() {
    return [{
      source: "/:path*",
      headers: [
        { key: "X-Content-Type-Options", value: "nosniff" },
        { key: "X-Frame-Options", value: "DENY" },
        { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
      ],
    }];
  },
};

export default nextConfig;
