import type { NextConfig } from "next";

// Vercel-managed builds receive their deployment ID from Vercel. Externally built
// standalone artifacts set NEXT_DEPLOYMENT_ID to a stable build identifier.
const deploymentId = (process.env.NEXT_DEPLOYMENT_ID ?? "").trim() || undefined;

const nextConfig: NextConfig = {
  ...(deploymentId ? { deploymentId } : {}),
  // Standalone output powers self-hosted `bun run start` and the Vercel
  // container image. Native Vercel builds keep the default per-route output.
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
