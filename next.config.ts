import type { NextConfig } from "next";

// Vercel-managed builds receive their deployment ID from Vercel. Externally built
// standalone artifacts set NEXT_DEPLOYMENT_ID to a stable build identifier.
const deploymentId = (process.env.NEXT_DEPLOYMENT_ID ?? "").trim() || undefined;

// PostHog reverse proxy: route to the region in NEXT_PUBLIC_POSTHOG_HOST (us.i.posthog.com or eu.i.posthog.com).
const posthogApiHost = new URL(
  (process.env.NEXT_PUBLIC_POSTHOG_HOST ?? "").trim() || "https://us.i.posthog.com",
).hostname;
const posthogAssetHost = posthogApiHost.replace(".i.posthog.com", "-assets.i.posthog.com");

const nextConfig: NextConfig = {
  ...(deploymentId ? { deploymentId } : {}),
  async rewrites() {
    return [
      {
        source: "/ingest/static/:path*",
        destination: `https://${posthogAssetHost}/static/:path*`,
      },
      {
        source: "/ingest/array/:path*",
        destination: `https://${posthogAssetHost}/array/:path*`,
      },
      {
        source: "/ingest/:path*",
        destination: `https://${posthogApiHost}/:path*`,
      },
    ];
  },
  // Required to support PostHog trailing-slash API requests.
  skipTrailingSlashRedirect: true,
  // Standalone output powers self-hosted `bun run start` and the Vercel
  // container image. Native Vercel builds keep the default per-route output.
  output: process.env.BUILD_STANDALONE === "1" ? "standalone" : undefined,
  typescript: {
    ignoreBuildErrors: true,
  },
  reactStrictMode: false,
  experimental: {
    // Reuse recently visited dynamic route payloads in the client router for 30s.
    // Server data caches stay authoritative; this only avoids repeated RSC round trips.
    staleTimes: { dynamic: 30 },
  },
  images: {
    // Uploaded media is served same-origin (/api/media, /uploads). The only accepted
    // remote image source is Google profile avatars from OAuth sign-in.
    remotePatterns: [
      { protocol: "https", hostname: "lh3.googleusercontent.com" },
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
