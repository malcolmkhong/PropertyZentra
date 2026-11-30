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
    const h = await headers();
    const host = h.get("x-forwarded-host") ?? h.get("host");
    const proto = h.get("x-forwarded-proto") ?? "https";
    if (host) return `${proto}://${host}`;
  } catch {
    // headers() unavailable (static generation pass) — fall through
  }
  return "http://localhost:3000";
}

export default async function robots(): Promise<MetadataRoute.Robots> {
  const BASE = await resolveBase();
  return {
    rules: [
      {
        userAgent: "*",
        allow: "/",
        disallow: ["/admin", "/account", "/api"],
      },
    ],
    sitemap: `${BASE}/sitemap.xml`,
  };
}
