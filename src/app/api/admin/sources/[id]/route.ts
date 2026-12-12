import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/core/db";
import { auditLog } from "@/lib/core/audit";
import { requireAdminFresh } from "@/lib/auth/server/session";
import { updateSource } from "@/lib/services/sources";
import { serviceErrorBody } from "@/lib/services/service-utils";

export const dynamic = "force-dynamic";

/**
 * Source names may contain "/" (e.g. "NAPIC / JPPH"). Clients double-encode the name in the
 * path and also send ?name= — resolve the identifier tolerantly whichever way it arrives.
 */
function resolveName(raw: string | null, queryName: string | null): string {
  if (queryName) return queryName;
  let decoded = raw ?? "";
  for (let i = 0; i < 2 && decoded.includes("%"); i += 1) {
    try { decoded = decodeURIComponent(decoded); } catch { break; }
  }
  return decoded;
}

type RouteContext = { params: Promise<{ id: string }> };

// PATCH /api/admin/sources/[id] — fields, rename, status toggle; rules in updateSource
// (src/lib/services/sources.ts). "Check now" is POST /api/admin/sources/[id]/sync.
export async function PATCH(req: NextRequest, ctx: RouteContext) {
  const { user, error } = await requireAdminFresh();
  if (error) return error;
  try {
    const { id } = await ctx.params;
    const name = resolveName(id, req.nextUrl.searchParams.get("name"));
    const body = (await req.json()) as Record<string, unknown>;
    const { item } = await updateSource(name, body, { id: user.id, name: user.name });
    return NextResponse.json({ item });
  } catch (e) {
    const refused = serviceErrorBody(e);
    if (refused) return NextResponse.json(refused.body, { status: refused.status });
    console.error("PATCH /api/admin/sources/[id]", e);
    return NextResponse.json({ error: "Failed to update source" }, { status: 500 });
  }
}

// DELETE /api/admin/sources/[id]
export async function DELETE(req: NextRequest, ctx: RouteContext) {
  const { user, error } = await requireAdminFresh();
  if (error) return error;
  try {
    const { id } = await ctx.params;
    const name = resolveName(id, req.nextUrl.searchParams.get("name"));
    const existing = await db.researchSource.findUnique({ where: { name } });
    if (!existing) return NextResponse.json({ error: "Source not found" }, { status: 404 });

    await db.researchSource.delete({ where: { name } });

    await auditLog({ source: "admin", action: "source_delete", message: `Research source deleted: ${existing.name}`, meta: { name: existing.name, by: user.name } });

    return NextResponse.json({ ok: true });
  } catch (e) {
    console.error("DELETE /api/admin/sources/[id]", e);
    return NextResponse.json({ error: "Failed to delete source" }, { status: 500 });
  }
}
