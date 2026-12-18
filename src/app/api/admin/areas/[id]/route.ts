/**
 * [INPUT]: depends on admin auth, area update service and public cache invalidation
 * [OUTPUT]: PATCH and DELETE admin area handlers
 * [POS]: admin area write route; invalidates the public areas cache after deletes
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */
import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/core/db";
import { requireAdminFresh } from "@/lib/auth/server/session";
import { auditLog } from "@/lib/core/audit";
import { errorMessage } from "@/lib/core/api-client";
import { updateArea } from "@/lib/services/areas";
import { invalidatePublicCache, PUBLIC_CACHE_TAGS } from "@/lib/core/public-cache";
import { serviceErrorBody } from "@/lib/services/service-utils";

/** PATCH /api/admin/areas/[id] — partial update (rules in src/lib/services/areas.ts). */
export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { user, error } = await requireAdminFresh();
  if (error) return error;
  const { id } = await params;

  try {
    const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
    if (!body) return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
    const { item } = await updateArea(id, body, { id: user.id, name: user.name });
    return NextResponse.json({ item });
  } catch (err) {
    const refused = serviceErrorBody(err);
    if (refused) return NextResponse.json(refused.body, { status: refused.status });
    return NextResponse.json({ error: errorMessage(err, "Failed to update area") }, { status: 500 });
  }
}
/** DELETE /api/admin/areas/[id] */
export async function DELETE(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { user, error } = await requireAdminFresh();
  if (error) return error;
  const { id } = await params;

  try {
    const existing = await db.area.findUnique({ where: { id }, select: { id: true, name: true } });
    if (!existing) return NextResponse.json({ error: "Area not found" }, { status: 404 });

    // Deleting would silently detach these records from the area — refuse while anything still uses it
    const [listings, projects, transactions] = await Promise.all([
      db.property.count({ where: { areaId: id } }),
      db.project.count({ where: { areaId: id } }),
      db.transaction.count({ where: { areaId: id } }),
    ]);
    const inUse = [
      listings && `${listings} listing(s)`,
      projects && `${projects} project(s)`,
      transactions && `${transactions} transaction(s)`,
    ].filter(Boolean);
    if (inUse.length > 0) {
      return NextResponse.json(
        { error: `"${existing.name}" is still used by ${inUse.join(", ")}. Move them to another area first, then delete it.` },
        { status: 409 }
      );
    }

    await db.area.delete({ where: { id } });
    await auditLog({ source: "admin", action: "delete", message: `Area deleted by ${user.name}`, meta: { id, name: existing.name } });
    invalidatePublicCache(PUBLIC_CACHE_TAGS.areas);
    return NextResponse.json({ ok: true });
  } catch (err) {
    return NextResponse.json(
      { error: errorMessage(err, "Failed to delete area") },
      { status: 500 }
    );
  }
}
