/**
 * [INPUT]: depends on admin auth, blog content services and public cache invalidation
 * [OUTPUT]: PATCH and DELETE admin blog handlers
 * [POS]: admin blog write route; invalidates the public content cache after deletes
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */
import { serviceErrorBody } from "@/lib/core/validation";
import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/core/db";
import { auditLog } from "@/lib/core/audit";
import { requireAdminFresh } from "@/lib/auth/server/session";
import { BLOG_EDIT_FIELDS, ContentError, checkBlogPostUpdate, checkBlogStatus, setBlogStatus, updateBlogPost } from "@/lib/services/content";
import { invalidatePublicCache, PUBLIC_CACHE_TAGS } from "@/lib/core/public-cache";

export const dynamic = "force-dynamic";

type RouteContext = { params: Promise<{ id: string }> };

// PATCH /api/admin/blog/[id] — fields (auto versioning) and/or status, rules in src/lib/services/content.ts
export async function PATCH(req: NextRequest, ctx: RouteContext) {
  const { user, error } = await requireAdminFresh();
  if (error) return error;
  try {
    const { id } = await ctx.params;
    const body = (await req.json()) as Record<string, unknown>;
    const actor = { id: user.id, name: user.name || "admin" };
    const editsFields = BLOG_EDIT_FIELDS.some((k) => body[k] !== undefined);
    const changesStatus = body.status !== undefined && body.status !== null;
    if (!editsFields && !changesStatus) return NextResponse.json({ error: "Nothing to update" }, { status: 400 });
    // check both parts before writing either, so a refused status never leaves a half-saved edit
    if (editsFields) await checkBlogPostUpdate(id, body);
    if (changesStatus) await checkBlogStatus(id, body as { status: unknown });
    if (editsFields) await updateBlogPost(id, body, actor);
    if (changesStatus) await setBlogStatus(id, { status: body.status, scheduledAt: body.scheduledAt, publishedAt: body.publishedAt }, actor);
    const item = await db.blogPost.findUnique({ where: { id }, include: { versions: { orderBy: { version: "desc" } } } });
    return NextResponse.json({ item });
  } catch (e) {
    const refused = serviceErrorBody(e);
    if (refused) return NextResponse.json(refused.body, { status: refused.status });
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

    await auditLog({ source: "admin", action: "blog_delete", message: `Blog post deleted: ${existing.title} (${existing.slug})`, meta: { id, slug: existing.slug, by: user.name } });
    invalidatePublicCache(PUBLIC_CACHE_TAGS.content);

    return NextResponse.json({ ok: true });
  } catch (e) {
    console.error("DELETE /api/admin/blog/[id]", e);
    return NextResponse.json({ error: "Failed to delete blog post" }, { status: 500 });
  }
}
