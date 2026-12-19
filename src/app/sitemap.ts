import { headers } from "next/headers";
import type { MetadataRoute } from "next";
import { db } from "@/lib/core/db";
import { cachedPublicQuery, PUBLIC_CACHE_TAGS } from "@/lib/core/public-cache";

// Sitemap is generated per request so database queries never run during image build.
export const dynamic = "force-dynamic";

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
    const requestHeaders = await headers();
    const host = requestHeaders.get("x-forwarded-host") ?? requestHeaders.get("host");
    const protocol = requestHeaders.get("x-forwarded-proto") ?? "https";
    if (host) return `${protocol}://${host}`;
  } catch {
    // headers() unavailable (e.g. static generation pass) — fall through
  }
  return "http://localhost:3000";
}

const loadSitemapRows = cachedPublicQuery(
  () =>
    Promise.all([
      db.property.findMany({ where: { status: { in: ["ACTIVE", "SOLD", "RENTED"] } }, select: { slug: true, updatedAt: true } }),
      db.area.findMany({ select: { slug: true, updatedAt: true } }),
      db.project.findMany({ where: { status: "ACTIVE" }, select: { slug: true, updatedAt: true } }),
      db.blogPost.findMany({ where: { status: "PUBLISHED" }, select: { slug: true, updatedAt: true } }),
      db.newsArticle.findMany({ where: { status: "PUBLISHED" }, select: { slug: true, updatedAt: true } }),
    ]),
  ["public-sitemap-rows"],
  { revalidate: 300, tags: [PUBLIC_CACHE_TAGS.properties, PUBLIC_CACHE_TAGS.areas, PUBLIC_CACHE_TAGS.projects, PUBLIC_CACHE_TAGS.content] },
);

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const baseUrl = await resolveBase();
  const staticPages: MetadataRoute.Sitemap = [
    { url: `${baseUrl}/`, changeFrequency: "daily", priority: 1 },
    { url: `${baseUrl}/properties`, changeFrequency: "hourly", priority: 0.9 },
    { url: `${baseUrl}/areas`, changeFrequency: "weekly", priority: 0.8 },
    { url: `${baseUrl}/projects`, changeFrequency: "weekly", priority: 0.8 },
    { url: `${baseUrl}/agents`, changeFrequency: "weekly", priority: 0.6 },
    { url: `${baseUrl}/market-intelligence`, changeFrequency: "daily", priority: 0.8 },
    { url: `${baseUrl}/home-loan`, changeFrequency: "weekly", priority: 0.7 },
    { url: `${baseUrl}/banking`, changeFrequency: "weekly", priority: 0.7 },
    { url: `${baseUrl}/investment`, changeFrequency: "weekly", priority: 0.7 },
    { url: `${baseUrl}/news`, changeFrequency: "daily", priority: 0.7 },
    { url: `${baseUrl}/blog`, changeFrequency: "daily", priority: 0.7 },
    { url: `${baseUrl}/about-us`, changeFrequency: "monthly", priority: 0.4 },
    { url: `${baseUrl}/contact-us`, changeFrequency: "monthly", priority: 0.4 },
    { url: `${baseUrl}/compare`, changeFrequency: "monthly", priority: 0.5 },
  ];

  try {
    const [properties, areas, projects, posts, news] = await loadSitemapRows();
    return [
      ...staticPages,
      ...properties.map((property) => ({ url: `${baseUrl}/property/${property.slug}`, lastModified: property.updatedAt, changeFrequency: "daily" as const, priority: 0.8 })),
      ...areas.map((area) => ({ url: `${baseUrl}/areas/${area.slug}`, lastModified: area.updatedAt, changeFrequency: "weekly" as const, priority: 0.7 })),
      ...projects.map((project) => ({ url: `${baseUrl}/projects/${project.slug}`, lastModified: project.updatedAt, changeFrequency: "weekly" as const, priority: 0.7 })),
      ...posts.map((post) => ({ url: `${baseUrl}/blog/${post.slug}`, lastModified: post.updatedAt, changeFrequency: "monthly" as const, priority: 0.6 })),
      ...news.map((article) => ({ url: `${baseUrl}/news/${article.slug}`, lastModified: article.updatedAt, changeFrequency: "monthly" as const, priority: 0.6 })),
    ];
  } catch {
    return staticPages;
  }
}
