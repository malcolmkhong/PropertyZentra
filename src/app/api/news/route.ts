import { NextRequest, NextResponse } from "next/server";
import { readPagination } from "@/lib/core/pagination";
import { db } from "@/lib/core/db";

export const dynamic = "force-dynamic";

/**
 * GET /api/news?category=&q=&page=&pageSize=
 * Returns published news briefs: { items, total, page, pageSize }
 */
export async function GET(req: NextRequest) {
  try {
    const sp = req.nextUrl.searchParams;
    const category = sp.get("category")?.trim() || undefined;
    const q = sp.get("q")?.trim() || undefined;
    const { page, pageSize, skip } = readPagination(sp, { defaultPageSize: 12, maxPageSize: 60 });

    const NEWS_CATEGORIES = ["MARKET", "POLICY", "FINANCING", "INFRASTRUCTURE", "INDUSTRY", "LEGAL"];
    const where: Record<string, unknown> = { status: "PUBLISHED" };
    if (category && NEWS_CATEGORIES.includes(category)) where.category = category;
    if (q) {
      where.OR = [
        { title: { contains: q } },
        { summary: { contains: q } },
        { publisher: { contains: q } },
      ];
    }

    const [items, total] = await Promise.all([
      db.newsArticle.findMany({
        where,
        orderBy: [{ publishedAt: "desc" }],
        skip,
        take: pageSize,
        select: {
          id: true,
          slug: true,
          title: true,
          summary: true,
          publisher: true,
          sourceUrl: true,
          cover: true,
          category: true,
          aiSummary: true,
          status: true,
          publishedAt: true,
          verifiedAt: true,
        },
      }),
      db.newsArticle.count({ where }),
    ]);

    return NextResponse.json({ items, total, page, pageSize });
  } catch (err) {
    console.error("GET /api/news failed:", err);
    return NextResponse.json({ error: "Failed to load news articles" }, { status: 500 });
  }
}
