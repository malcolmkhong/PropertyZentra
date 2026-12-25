/**
 * [INPUT]: depends on admin auth, news content services and public cache invalidation
 * [OUTPUT]: PATCH and DELETE admin news handlers
 * [POS]: admin news write route; invalidates the public content cache after deletes
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */
import { serviceErrorBody } from "@/lib/core/validation";
import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/core/db";
import { auditLog } from "@/lib/core/audit";
import { requireAdminFresh } from "@/lib/auth/server/session";
import { ContentError, NEWS_EDIT_FIELDS, checkNewsArticleUpdate, checkNewsStatus, setNewsStatus, updateNewsArticle } from "@/lib/services/content";
import { invalidatePublicCache, PUBLIC_CACHE_TAGS } from "@/lib/core/public-cache";

export const dynamic = "force-dynamic";

type RouteContext = { params: Promise<{ id: string }> };

// PATCH /api/admin/news/[id] — fields and/or status, rules in src/lib/services/content.ts
export async function PATCH(req: NextRequest, ctx: RouteContext) {
  const { user, error } = await requireAdminFresh();
  if (error) return error;
  try {
    const { id } = await ctx.params;
    const body = (await req.json()) as Record<string, unknown>;
    const actor = { id: user.id, name: user.name || "admin" };
    const editsFields = NEWS_EDIT_FIELDS.some((k) => body[k] !== undefined);
    const changesStatus = body.status !== undefined && body.status !== null;
    if (!editsFields && !changesStatus) return NextResponse.json({ error: "Nothing to update" }, { status: 400 });
    if (editsFields) await checkNewsArticleUpdate(id, body);
    if (changesStatus) await checkNewsStatus(id, body.status);
    if (editsFields) await updateNewsArticle(id, body, actor);
    if (changesStatus) await setNewsStatus(id, body.status, actor);
    const item = await db.newsArticle.findUnique({ where: { id } });
    return NextResponse.json({ item });
  } catch (e) {
    const refused = serviceErrorBody(e);
    if (refused) return NextResponse.json(refused.body, { status: refused.status });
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

    await auditLog({ source: "admin", action: "news_delete", message: `News entry deleted: ${existing.title} (${existing.publisher})`, meta: { id, by: user.name } });
    invalidatePublicCache(PUBLIC_CACHE_TAGS.content);

    return NextResponse.json({ ok: true });
  } catch (e) {
    console.error("DELETE /api/admin/news/[id]", e);
    return NextResponse.json({ error: "Failed to delete news entry" }, { status: 500 });
  }
}
