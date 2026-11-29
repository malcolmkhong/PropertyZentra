import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireAdminFresh } from "@/lib/session";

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

async function uniqueSlug(base: string, excludeId?: string): Promise<string> {
  let slug = base;
  let i = 2;
  for (;;) {
    const found = await db.newsArticle.findUnique({ where: { slug } });
    if (!found || found.id === excludeId) return slug;
    slug = `${base}-${i}`;
    i += 1;
  }
}

type RouteContext = { params: Promise<{ id: string }> };

// PATCH /api/admin/news/[id]
export async function PATCH(req: NextRequest, ctx: RouteContext) {
  const { user, error } = await requireAdminFresh();
  if (error) return error;
  try {
    const { id } = await ctx.params;
    const existing = await db.newsArticle.findUnique({ where: { id } });
    if (!existing) return NextResponse.json({ error: "News entry not found" }, { status: 404 });

    const body = (await req.json()) as Record<string, unknown>;
    const data: Record<string, unknown> = {};

    if (typeof body.title === "string" && body.title.trim()) data.title = body.title.trim();
    if (typeof body.slug === "string" && body.slug.trim() && slugify(body.slug) !== existing.slug) {
      data.slug = await uniqueSlug(slugify(body.slug), id);
    }
    if (typeof body.publisher === "string" && body.publisher.trim()) data.publisher = body.publisher.trim();
    if (typeof body.summary === "string" && body.summary.trim()) data.summary = body.summary.trim();
    if ("content" in body) data.content = body.content ? String(body.content).trim() || null : null;
    if ("cover" in body) data.cover = body.cover ? String(body.cover).trim() || null : null;
    if (typeof body.sourceUrl === "string" && body.sourceUrl.trim()) {
      const url = body.sourceUrl.trim();
      if (!url.startsWith("https://")) {
        return NextResponse.json({ error: "sourceUrl must be a secure https URL" }, { status: 400 });
      }
      data.sourceUrl = url;
    }
    if (CATEGORIES.includes(String(body.category))) data.category = String(body.category);
    if ("aiSummary" in body) data.aiSummary = Boolean(body.aiSummary);
    if ("relatedAreas" in body) data.relatedAreas = JSON.stringify(toStringArray(body.relatedAreas));
    if ("relatedCategories" in body) data.relatedCategories = JSON.stringify(toStringArray(body.relatedCategories));

    const nextStatus = STATUSES.includes(String(body.status)) ? String(body.status) : null;
    if (nextStatus && nextStatus !== existing.status) {
      data.status = nextStatus;
      if (nextStatus === "PUBLISHED" && !existing.verifiedAt) data.verifiedAt = new Date();
    }

    const updated = await db.newsArticle.update({ where: { id }, data });

    if (data.status && data.status !== existing.status) {
      await db.systemLog.create({
        data: {
          level: "AUDIT", source: "admin", action: "news_status",
          message: `News entry "${existing.title}" status: ${existing.status} -> ${data.status}`,
          meta: JSON.stringify({ id, by: user.name }),
        },
      });
    }
    await db.systemLog.create({
      data: {
        level: "AUDIT", source: "admin", action: "news_edit",
        message: `News entry "${updated.title}" updated (${data.status && data.status !== existing.status ? "with status change" : "metadata"})`,
        meta: JSON.stringify({ id, fields: Object.keys(data), by: user.name }),
      },
    });

    return NextResponse.json({ item: updated });
  } catch (e) {
    console.error("PATCH /api/admin/news/[id]", e);
    return NextResponse.json({ error: "Failed to update news entry" }, { status: 500 });
  }
}

// DELETE /api/admin/news/[id]
export async function DELETE(_req: NextRequest, ctx: RouteContext) {
  const { user, error } = await requireAdminFresh();
  if (error) return error;
  try {
    const { id } = await ctx.params;
    const existing = await db.newsArticle.findUnique({ where: { id } });
    if (!existing) return NextResponse.json({ error: "News entry not found" }, { status: 404 });

    await db.newsArticle.delete({ where: { id } });

    await db.systemLog.create({
      data: {
        level: "AUDIT", source: "admin", action: "news_delete",
        message: `News entry deleted: ${existing.title} (${existing.publisher})`,
        meta: JSON.stringify({ id, by: user.name }),
      },
    });

    return NextResponse.json({ ok: true });
  } catch (e) {
    console.error("DELETE /api/admin/news/[id]", e);
    return NextResponse.json({ error: "Failed to delete news entry" }, { status: 500 });
  }
}
