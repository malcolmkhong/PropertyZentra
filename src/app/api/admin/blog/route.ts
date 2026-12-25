import { serviceErrorBody } from "@/lib/core/validation";
import { NextRequest, NextResponse } from "next/server";
import { readPagination } from "@/lib/core/pagination";
import { db } from "@/lib/core/db";
import { requireAdminFresh } from "@/lib/auth/server/session";
import type { Prisma } from "@prisma/client";
import { BLOG_STATUSES as STATUSES, ContentError, createBlogPost } from "@/lib/services/content";

export const dynamic = "force-dynamic";

// GET /api/admin/blog?q=&status=&category=&page=&pageSize=
export async function GET(req: NextRequest) {
  const { error } = await requireAdminFresh();
  if (error) return error;
  try {
    const sp = req.nextUrl.searchParams;
    const { page, pageSize, skip } = readPagination(sp, { defaultPageSize: 20, maxPageSize: 100 });
    const q = (sp.get("q") || "").trim();
    const status = sp.get("status") || "";
    const category = (sp.get("category") || "").trim();

    const where: Prisma.BlogPostWhereInput = {};
    if (STATUSES.includes(status)) where.status = status;
    if (category) where.category = category;
    if (q) {
      where.OR = [
        { title: { contains: q } },
        { slug: { contains: q } },
        { author: { contains: q } },
      ];
    }

    const [items, total] = await Promise.all([
      db.blogPost.findMany({
        where,
        orderBy: { updatedAt: "desc" },
        skip,
        take: pageSize,
        include: { versions: { orderBy: { version: "desc" } } },
      }),
      db.blogPost.count({ where }),
    ]);

    return NextResponse.json({ items, total, page, pageSize });
  } catch (e) {
    console.error("GET /api/admin/blog", e);
    return NextResponse.json({ error: "Failed to load blog posts" }, { status: 500 });
  }
}

// POST /api/admin/blog — rules in src/lib/services/content.ts
export async function POST(req: NextRequest) {
  const { user, error } = await requireAdminFresh();
  if (error) return error;
  try {
    const body = (await req.json()) as Record<string, unknown>;
    const post = await createBlogPost(body, { name: user.name });
    return NextResponse.json({ item: post }, { status: 201 });
  } catch (e) {
    const refused = serviceErrorBody(e);
    if (refused) return NextResponse.json(refused.body, { status: refused.status });
    console.error("POST /api/admin/blog", e);
    return NextResponse.json({ error: "Failed to create blog post" }, { status: 500 });
  }
}
