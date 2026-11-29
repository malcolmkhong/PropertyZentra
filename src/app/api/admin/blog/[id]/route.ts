import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireAdminFresh } from "@/lib/session";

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

type RouteContext = { params: Promise<{ id: string }> };

// PATCH /api/admin/blog/[id] — fields + status transitions + auto versioning
export async function PATCH(req: NextRequest, ctx: RouteContext) {
  const { user, error } = await requireAdminFresh();
  if (error) return error;
  try {
    const { id } = await ctx.params;
    const existing = await db.blogPost.findUnique({ where: { id } });
    if (!existing) return NextResponse.json({ error: "Blog post not found" }, { status: 404 });

    const body = (await req.json()) as Record<string, unknown>;
    const data: Record<string, unknown> = {};

    if (typeof body.title === "string" && body.title.trim()) data.title = body.title.trim();
    if (typeof body.slug === "string" && body.slug.trim() && slugify(body.slug) !== existing.slug) {
      data.slug = await uniqueSlug(slugify(body.slug), id);
    }
    if (typeof body.excerpt === "string" && body.excerpt.trim()) data.excerpt = body.excerpt.trim();
    if (typeof body.content === "string" && body.content.trim()) data.content = body.content;
    if (typeof body.category === "string" && body.category.trim()) data.category = body.category.trim();
    if ("cover" in body) data.cover = body.cover ? String(body.cover).trim() || null : null;
    if (typeof body.author === "string" && body.author.trim()) data.author = body.author.trim();
    if ("seoTitle" in body) data.seoTitle = body.seoTitle ? String(body.seoTitle).trim() || null : null;
    if ("seoDescription" in body) data.seoDescription = body.seoDescription ? String(body.seoDescription).trim() || null : null;
    if ("tags" in body) data.tags = JSON.stringify(toStringArray(body.tags));
    if ("references" in body) data.references = JSON.stringify(parseReferenceRows(body.references));
    if ("relatedAreas" in body) data.relatedAreas = JSON.stringify(toStringArray(body.relatedAreas));
    if ("scheduledAt" in body) data.scheduledAt = toDateOrNull(body.scheduledAt);

    // status transition
    const nextStatus = STATUSES.includes(String(body.status)) ? String(body.status) : null;
    if (nextStatus && nextStatus !== existing.status) {
      data.status = nextStatus;
      if (nextStatus === "PUBLISHED" && !existing.publishedAt) data.publishedAt = new Date();
      if (nextStatus === "SCHEDULED" && !data.scheduledAt && existing.scheduledAt) data.scheduledAt = existing.scheduledAt;
    }

    // explicit publishedAt (e.g. "Publish now" re-publication refreshes the date)
    if ("publishedAt" in body && body.publishedAt) {
      const d = toDateOrNull(body.publishedAt);
      if (d) data.publishedAt = d;
    }

    // auto versioning: archive the pre-edit snapshot when title or content changes
    const contentChanged = typeof data.content === "string" && data.content !== existing.content;
    const titleChanged = typeof data.title === "string" && data.title !== existing.title;
    if (contentChanged || titleChanged) {
      data.version = existing.version + 1;
      if (contentChanged) data.readingMinutes = readingMinutesOf(String(data.content));
    }

    const updated = await db.$transaction(async (tx) => {
      if (contentChanged || titleChanged) {
        await tx.articleVersion.create({
          data: {
            postId: existing.id,
            version: existing.version,
            title: existing.title,
            content: existing.content,
            editedBy: user.name || "admin",
          },
        });
      }
      return tx.blogPost.update({ where: { id }, data, include: { versions: { orderBy: { version: "desc" } } } });
    });

    if (data.status && data.status !== existing.status) {
      await db.systemLog.create({
        data: {
          level: "AUDIT", source: "admin", action: "blog_status",
          message: `Blog post "${existing.title}" status: ${existing.status} -> ${data.status}`,
          meta: JSON.stringify({ id, by: user.name }),
        },
      });
    }
    if (contentChanged || titleChanged) {
      await db.systemLog.create({
        data: {
          level: "AUDIT", source: "admin", action: "blog_edit",
          message: `Blog post "${updated.title}" edited — previous revision archived as v${existing.version}`,
          meta: JSON.stringify({ id, newVersion: updated.version, by: user.name }),
        },
      });
    } else if (Object.keys(data).length > 0) {
      await db.systemLog.create({
        data: {
          level: "AUDIT", source: "admin", action: "blog_edit",
          message: `Blog post "${existing.title}" metadata updated`,
          meta: JSON.stringify({ id, fields: Object.keys(data), by: user.name }),
        },
      });
    }

    return NextResponse.json({ item: updated });
  } catch (e) {
    console.error("PATCH /api/admin/blog/[id]", e);
    return NextResponse.json({ error: "Failed to update blog post" }, { status: 500 });
  }
}

// DELETE /api/admin/blog/[id] — removes the post and cascades its versions
export async function DELETE(_req: NextRequest, ctx: RouteContext) {
  const { user, error } = await requireAdminFresh();
  if (error) return error;
  try {
    const { id } = await ctx.params;
    const existing = await db.blogPost.findUnique({ where: { id } });
    if (!existing) return NextResponse.json({ error: "Blog post not found" }, { status: 404 });

    await db.blogPost.delete({ where: { id } }); // ArticleVersion rows cascade via schema

    await db.systemLog.create({
      data: {
        level: "AUDIT", source: "admin", action: "blog_delete",
        message: `Blog post deleted: ${existing.title} (${existing.slug})`,
        meta: JSON.stringify({ id, slug: existing.slug, by: user.name }),
      },
    });

    return NextResponse.json({ ok: true });
  } catch (e) {
    console.error("DELETE /api/admin/blog/[id]", e);
    return NextResponse.json({ error: "Failed to delete blog post" }, { status: 500 });
  }
}
