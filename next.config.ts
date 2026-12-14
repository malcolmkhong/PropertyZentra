import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Standalone output is only for self-hosted `bun run start`. Vercel builds
  // without it so routes share functions instead of one full bundle per route.
  output: process.env.BUILD_STANDALONE === "1" ? "standalone" : undefined,
  typescript: {
    ignoreBuildErrors: true,
  },
  reactStrictMode: false,
  images: {
    remotePatterns: [
      { protocol: "https", hostname: "**" },
    ],
  },
  outputFileTracingExcludes: {
    "/*": [
      "node_modules/.prisma/client/query_engine*.node*",
      "node_modules/@prisma/engines/**/*",
      "node_modules/prisma/**/*",
    ],
    "next-server": [
      "node_modules/.prisma/client/query_engine*.node*",
      "node_modules/@prisma/engines/**/*",
      "node_modules/prisma/**/*",
    ],
  },
};

export default nextConfig;
