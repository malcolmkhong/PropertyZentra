import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireAdminFresh } from "@/lib/session";
import type { Prisma } from "@prisma/client";

export const dynamic = "force-dynamic";

const STATUSES = ["DRAFT", "IN_REVIEW", "APPROVED", "SCHEDULED", "PUBLISHED", "ARCHIVED"];

function slugify(s: string): string {
  return s.toLowerCase().trim().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 80) || "post";
}

function toStringArray(v: unknown): string[] {
  if (Array.isArray(v)) return v.map((x) => String(x).trim()).filter(Boolean);
  if (typeof v === "string") return v.split(",").map((x) => x.trim()).filter(Boolean);
  return [];
}

function parseReferenceRows(v: unknown): { label: string; url: string }[] {
  const rows: { label: string; url: string }[] = [];
  const push = (line: string) => {
    const [label, url] = line.split("|").map((s) => s.trim());
    if (url) rows.push({ label: label || "Reference", url });
    else if (label) rows.push({ label, url: "" });
  };
  if (Array.isArray(v)) v.map((x) => String(x)).forEach(push);
  else if (typeof v === "string") v.split("\n").map((l) => l.trim()).filter(Boolean).forEach(push);
  return rows;
}

function readingMinutesOf(content: string): number {
  const words = content.trim().split(/\s+/).filter(Boolean).length;
  return Math.max(1, Math.round(words / 200));
}

async function uniqueSlug(base: string, excludeId?: string): Promise<string> {
  let slug = base;
  let i = 2;
  for (;;) {
    const found = await db.blogPost.findUnique({ where: { slug } });
    if (!found || found.id === excludeId) return slug;
    slug = `${base}-${i}`;
    i += 1;
  }
}

function toDateOrNull(v: unknown): Date | null {
  if (!v) return null;
  const d = new Date(String(v));
  return Number.isNaN(d.getTime()) ? null : d;
}

// GET /api/admin/blog?q=&status=&category=&page=&pageSize=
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
        skip: (page - 1) * pageSize,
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

// POST /api/admin/blog
export async function POST(req: NextRequest) {
  const { user, error } = await requireAdminFresh();
  if (error) return error;
  try {
    const body = (await req.json()) as Record<string, unknown>;
    const title = String(body.title ?? "").trim();
    const excerpt = String(body.excerpt ?? "").trim();
    const content = String(body.content ?? "");
    const category = String(body.category ?? "").trim();

    const missing: string[] = [];
    if (!title) missing.push("title");
    if (!excerpt) missing.push("excerpt");
    if (!content.trim()) missing.push("content");
    if (!category) missing.push("category");
    if (missing.length) return NextResponse.json({ error: `Missing required fields: ${missing.join(", ")}` }, { status: 400 });

    const status = STATUSES.includes(String(body.status)) ? String(body.status) : "DRAFT";
    const scheduledAt = status === "SCHEDULED" ? toDateOrNull(body.scheduledAt) : null;
    if (status === "SCHEDULED" && !scheduledAt) {
      return NextResponse.json({ error: "A valid scheduledAt date is required for SCHEDULED posts" }, { status: 400 });
    }

    const slug = await uniqueSlug(slugify(String(body.slug ?? "") || title));
    const post = await db.blogPost.create({
      data: {
        slug,
        title,
        excerpt,
        content,
        cover: body.cover ? String(body.cover).trim() || null : null,
        category,
        tags: JSON.stringify(toStringArray(body.tags)),
        author: String(body.author ?? "").trim() || "RumahIQ Editorial",
        status,
        scheduledAt,
        version: 1,
        seoTitle: body.seoTitle ? String(body.seoTitle).trim() || null : null,
        seoDescription: body.seoDescription ? String(body.seoDescription).trim() || null : null,
        readingMinutes: readingMinutesOf(content),
        references: JSON.stringify(parseReferenceRows(body.references)),
        relatedAreas: JSON.stringify(toStringArray(body.relatedAreas)),
        publishedAt: status === "PUBLISHED" ? new Date() : null,
      },
    });

    await db.systemLog.create({
      data: {
        level: "AUDIT", source: "admin", action: "blog_create",
        message: `Blog post created: ${post.title} (${post.slug})`,
        meta: JSON.stringify({ id: post.id, slug: post.slug, status: post.status, by: user.name }),
      },
    });

    return NextResponse.json({ item: post }, { status: 201 });
  } catch (e) {
    console.error("POST /api/admin/blog", e);
    return NextResponse.json({ error: "Failed to create blog post" }, { status: 500 });
  }
}
