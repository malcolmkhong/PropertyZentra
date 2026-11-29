import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireAdminFresh } from "@/lib/session";
import type { Prisma } from "@prisma/client";

export const dynamic = "force-dynamic";

const STATUSES = ["PENDING", "PUBLISHED", "ARCHIVED"];
const CATEGORIES = ["MARKET", "POLICY", "FINANCING", "INFRASTRUCTURE", "INDUSTRY", "LEGAL"];

function slugify(s: string): string {
  return s.toLowerCase().trim().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 80) || "news";
}

function toStringArray(v: unknown): string[] {
  if (Array.isArray(v)) return v.map((x) => String(x).trim()).filter(Boolean);
  if (typeof v === "string") return v.split(",").map((x) => x.trim()).filter(Boolean);
  return [];
}

async function uniqueSlug(base: string): Promise<string> {
  let slug = base;
  let i = 2;
  for (;;) {
    const found = await db.newsArticle.findUnique({ where: { slug } });
    if (!found) return slug;
    slug = `${base}-${i}`;
    i += 1;
  }
}

// GET /api/admin/news?q=&status=&category=&page=&pageSize=
export async function GET(req: NextRequest) {
  const { error } = await requireAdminFresh();
  if (error) return error;
  try {
    const sp = req.nextUrl.searchParams;
    const page = Math.max(1, Number(sp.get("page")) || 1);
    const pageSize = Math.min(100, Math.max(1, Number(sp.get("pageSize")) || 20));
    const q = (sp.get("q") || "").trim();
    const status = sp.get("status") || "";
    const category = (sp.get("category") || "").trim();

    const where: Prisma.NewsArticleWhereInput = {};
    if (STATUSES.includes(status)) where.status = status;
    if (CATEGORIES.includes(category)) where.category = category;
    if (q) {
      where.OR = [
        { title: { contains: q } },
        { publisher: { contains: q } },
      ];
    }

    const [items, total] = await Promise.all([
      db.newsArticle.findMany({
        where,
        orderBy: { publishedAt: "desc" },
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
      db.newsArticle.count({ where }),
    ]);

    return NextResponse.json({ items, total, page, pageSize });
  } catch (e) {
    console.error("GET /api/admin/news", e);
    return NextResponse.json({ error: "Failed to load news articles" }, { status: 500 });
  }
}

// POST /api/admin/news
export async function POST(req: NextRequest) {
  const { user, error } = await requireAdminFresh();
  if (error) return error;
  try {
    const body = (await req.json()) as Record<string, unknown>;
    const title = String(body.title ?? "").trim();
    const publisher = String(body.publisher ?? "").trim();
    const summary = String(body.summary ?? "").trim();
    const sourceUrl = String(body.sourceUrl ?? "").trim();

    const missing: string[] = [];
    if (!title) missing.push("title");
    if (!publisher) missing.push("publisher");
    if (!summary) missing.push("summary");
    if (!sourceUrl) missing.push("sourceUrl");
    if (missing.length) return NextResponse.json({ error: `Missing required fields: ${missing.join(", ")}` }, { status: 400 });

    if (!sourceUrl.startsWith("https://")) {
      return NextResponse.json({ error: "sourceUrl must be a secure https URL" }, { status: 400 });
    }

    const status = STATUSES.includes(String(body.status)) ? String(body.status) : "PUBLISHED";
    const slug = await uniqueSlug(slugify(String(body.slug ?? "") || title));

    const article = await db.newsArticle.create({
      data: {
        slug,
        title,
        summary,
        content: body.content ? String(body.content).trim() || null : null,
        publisher,
        sourceUrl,
        cover: body.cover ? String(body.cover).trim() || null : null,
        category: CATEGORIES.includes(String(body.category)) ? String(body.category) : "MARKET",
        aiSummary: Boolean(body.aiSummary),
        relatedAreas: JSON.stringify(toStringArray(body.relatedAreas)),
        relatedCategories: JSON.stringify(toStringArray(body.relatedCategories)),
        status,
        publishedAt: new Date(),
        verifiedAt: status === "PUBLISHED" ? new Date() : null,
      },
    });

    await db.systemLog.create({
      data: {
        level: "AUDIT", source: "admin", action: "news_create",
        message: `News entry created: ${article.title} (${article.publisher})`,
        meta: JSON.stringify({ id: article.id, slug: article.slug, status: article.status, by: user.name }),
      },
    });

    return NextResponse.json({ item: article }, { status: 201 });
  } catch (e) {
    console.error("POST /api/admin/news", e);
    return NextResponse.json({ error: "Failed to create news entry" }, { status: 500 });
  }
}
