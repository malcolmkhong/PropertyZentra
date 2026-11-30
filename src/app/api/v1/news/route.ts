import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";

export const dynamic = "force-dynamic";

/**
 * GET /api/v1/news — published news briefs (scope: news:read).
 * Auth/paywall/scopes enforced by the central gate; business logic only here.
 *
 * Query params: category (MARKET|POLICY|FINANCING|INFRASTRUCTURE|INDUSTRY|LEGAL),
 * q (title/summary/publisher search), page (default 1), pageSize (default 12, max 60).
 */
export async function GET(req: NextRequest) {
  try {
    const sp = req.nextUrl.searchParams;
    const category = sp.get("category")?.trim() || undefined;
    const q = sp.get("q")?.trim() || undefined;
    const page = Math.max(1, Number.parseInt(sp.get("page") || "1", 10) || 1);
    const pageSize = Math.min(60, Math.max(1, Number.parseInt(sp.get("pageSize") || "12", 10) || 12));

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
        skip: (page - 1) * pageSize,
        take: pageSize,
        select: {
          slug: true,
          title: true,
          summary: true,
          publisher: true,
          sourceUrl: true,
          cover: true,
          category: true,
          aiSummary: true,
          publishedAt: true,
        },
      }),
      db.newsArticle.count({ where }),
    ]);

    return NextResponse.json({
      data: { items },
      meta: { total, page, pageSize },
    });
  } catch (err) {
    console.error("GET /api/v1/news failed:", err);
    return NextResponse.json(
      { error: { code: "INTERNAL_ERROR", message: "Failed to load news articles." } },
      { status: 500 },
    );
  }
}
