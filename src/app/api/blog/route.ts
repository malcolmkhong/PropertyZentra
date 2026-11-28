import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";

export const dynamic = "force-dynamic";

/**
 * GET /api/blog?category=&q=&page=&pageSize=
 * Returns published blog articles: { items, total, page, pageSize }
 */
export async function GET(req: NextRequest) {
  try {
    const sp = req.nextUrl.searchParams;
    const category = sp.get("category")?.trim() || undefined;
    const q = sp.get("q")?.trim() || undefined;
    const page = Math.max(1, Number.parseInt(sp.get("page") || "1", 10) || 1);
    const pageSize = Math.min(60, Math.max(1, Number.parseInt(sp.get("pageSize") || "12", 10) || 12));

    const where: Record<string, unknown> = { status: "PUBLISHED" };
    if (category) where.category = category;
    if (q) {
      where.OR = [
        { title: { contains: q } },
        { excerpt: { contains: q } },
        { content: { contains: q } },
        { author: { contains: q } },
      ];
    }

    const [items, total] = await Promise.all([
      db.blogPost.findMany({
        where,
        orderBy: [{ publishedAt: "desc" }, { createdAt: "desc" }],
        skip: (page - 1) * pageSize,
        take: pageSize,
        select: {
          id: true,
          slug: true,
          title: true,
          excerpt: true,
          cover: true,
          category: true,
          author: true,
          status: true,
          readingMinutes: true,
          views: true,
          publishedAt: true,
          updatedAt: true,
        },
      }),
      db.blogPost.count({ where }),
    ]);

    return NextResponse.json({ items, total, page, pageSize });
  } catch (err) {
    console.error("GET /api/blog failed:", err);
    return NextResponse.json({ error: "Failed to load blog articles" }, { status: 500 });
  }
}
