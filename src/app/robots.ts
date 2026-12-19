import { headers } from "next/headers";
import type { MetadataRoute } from "next";

/**
 * NEXT_PUBLIC_APP_URL wins when set (recommended in production); otherwise the
 * request origin is used so robots.txt always advertises the real deployment
 * domain instead of localhost.
 */
async function resolveBase(): Promise<string> {
  const envBase = process.env.NEXT_PUBLIC_APP_URL;
  if (envBase) return envBase.replace(/\/$/, "");
  try {
    const requestHeaders = await headers();
    const host = requestHeaders.get("x-forwarded-host") ?? requestHeaders.get("host");
    const protocol = requestHeaders.get("x-forwarded-proto") ?? "https";
    if (host) return `${protocol}://${host}`;
  } catch {
    // headers() unavailable (static generation pass) — fall through
  }
  return "http://localhost:3000";
}

export default async function robots(): Promise<MetadataRoute.Robots> {
  const baseUrl = await resolveBase();
  return {
    rules: [
      {
        userAgent: "*",
        allow: "/",
        disallow: ["/admin", "/agent", "/account", "/api", "/login", "/register", "/auth"],
      },
    ],
    sitemap: `${baseUrl}/sitemap.xml`,
  };
}
