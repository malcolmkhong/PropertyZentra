/**
 * [INPUT]: depends on admin auth, listing services and public cache invalidation
 * [OUTPUT]: PATCH and DELETE admin property handlers
 * [POS]: admin property write route; invalidates the public properties cache after deletes
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */
import { serviceErrorBody } from "@/lib/core/validation";
import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/core/db";
import { requireAdminFresh } from "@/lib/auth/server/session";
import { auditLog } from "@/lib/core/audit";
import { ListingError, adminUpdateListing } from "@/lib/services/listings";
import { invalidatePublicCache, PUBLIC_CACHE_TAGS } from "@/lib/core/public-cache";
import { errorMessage } from "@/lib/core/api-client";

/** PATCH /api/admin/properties/[id] — partial update + moderation (rules in src/lib/services/listings.ts). */
export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { user, error } = await requireAdminFresh();
  if (error) return error;
  const { id } = await params;

  try {
    const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
    if (!body) return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
    const { item } = await adminUpdateListing(id, body, { id: user.id, name: user.name });
    return NextResponse.json({ item });
  } catch (err) {
    const refused = serviceErrorBody(err);
    if (refused) return NextResponse.json(refused.body, { status: refused.status });
    return NextResponse.json(
      { error: errorMessage(err, "Failed to update property") },
      { status: 500 }
    );
  }
}

/** DELETE /api/admin/properties/[id] — blocked when users have saved the listing. */
export async function DELETE(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { user, error } = await requireAdminFresh();
  if (error) return error;
  const { id } = await params;

  try {
    const existing = await db.property.findUnique({ where: { id }, select: { id: true, title: true } });
    if (!existing) return NextResponse.json({ error: "Property not found" }, { status: 404 });

    const savedCount = await db.savedProperty.count({ where: { propertyId: id } });
    if (savedCount > 0) {
      return NextResponse.json({ error: "Has saved-by users; set inactive instead" }, { status: 409 });
    }

    await db.property.delete({ where: { id } });
    await auditLog({ source: "admin", action: "delete", message: `Property deleted by ${user.name}`, meta: { id, title: existing.title } });
    invalidatePublicCache(PUBLIC_CACHE_TAGS.properties);
    return NextResponse.json({ ok: true });
  } catch (err) {
    return NextResponse.json(
      { error: errorMessage(err, "Failed to delete property") },
      { status: 500 }
    );
  }
}
