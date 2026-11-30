import Link from "next/link";
import { headers } from "next/headers";
import type { MetadataRoute } from "next";
import { db } from "@/lib/db";

/**
 * Base URL for generated links. NEXT_PUBLIC_APP_URL wins when set (recommended
 * in production); otherwise the request origin is used, so the deployment
 * domain is picked up automatically and sitemap URLs never fall back to
 * localhost in production.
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
    // headers() unavailable (e.g. static generation pass) — fall through
  }
  return "http://localhost:3000";
}

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const BASE = await resolveBase();
  const statics: MetadataRoute.Sitemap = [
    { url: `${BASE}/`, changeFrequency: "daily", priority: 1 },
    { url: `${BASE}/properties`, changeFrequency: "hourly", priority: 0.9 },
    { url: `${BASE}/areas`, changeFrequency: "weekly", priority: 0.8 },
    { url: `${BASE}/projects`, changeFrequency: "weekly", priority: 0.8 },
    { url: `${BASE}/agents`, changeFrequency: "weekly", priority: 0.6 },
    { url: `${BASE}/market-intelligence`, changeFrequency: "daily", priority: 0.8 },
    { url: `${BASE}/home-loan`, changeFrequency: "weekly", priority: 0.7 },
    { url: `${BASE}/banking`, changeFrequency: "weekly", priority: 0.7 },
    { url: `${BASE}/investment`, changeFrequency: "weekly", priority: 0.7 },
    { url: `${BASE}/news`, changeFrequency: "daily", priority: 0.7 },
    { url: `${BASE}/blog`, changeFrequency: "daily", priority: 0.7 },
    { url: `${BASE}/about-us`, changeFrequency: "monthly", priority: 0.4 },
    { url: `${BASE}/contact-us`, changeFrequency: "monthly", priority: 0.4 },
    { url: `${BASE}/compare`, changeFrequency: "monthly", priority: 0.5 },
    { url: `${BASE}/login`, changeFrequency: "yearly", priority: 0.2 },
    { url: `${BASE}/register`, changeFrequency: "yearly", priority: 0.2 },
  ];

  try {
    const [properties, areas, projects, posts, news] = await Promise.all([
      db.property.findMany({ where: { status: { in: ["ACTIVE", "SOLD", "RENTED"] } }, select: { slug: true, updatedAt: true } }),
      db.area.findMany({ select: { slug: true, updatedAt: true } }),
      db.project.findMany({ where: { status: "ACTIVE" }, select: { slug: true, updatedAt: true } }),
      db.blogPost.findMany({ where: { status: "PUBLISHED" }, select: { slug: true, updatedAt: true } }),
      db.newsArticle.findMany({ where: { status: "PUBLISHED" }, select: { slug: true, updatedAt: true } }),
    ]);
    return [
      ...statics,
      ...properties.map((p) => ({ url: `${BASE}/property/${p.slug}`, lastModified: p.updatedAt, changeFrequency: "daily" as const, priority: 0.8 })),
      ...areas.map((a) => ({ url: `${BASE}/areas/${a.slug}`, lastModified: a.updatedAt, changeFrequency: "weekly" as const, priority: 0.7 })),
      ...projects.map((p) => ({ url: `${BASE}/projects/${p.slug}`, lastModified: p.updatedAt, changeFrequency: "weekly" as const, priority: 0.7 })),
      ...posts.map((b) => ({ url: `${BASE}/blog/${b.slug}`, lastModified: b.updatedAt, changeFrequency: "monthly" as const, priority: 0.6 })),
      ...news.map((n) => ({ url: `${BASE}/news/${n.slug}`, lastModified: n.updatedAt, changeFrequency: "monthly" as const, priority: 0.6 })),
    ];
  } catch {
    return statics;
  }
}
