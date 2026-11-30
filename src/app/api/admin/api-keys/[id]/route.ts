import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireAdminFresh } from "@/lib/session";

export const dynamic = "force-dynamic";

/**
 * DELETE /api/admin/api-keys/[id] — revoke a key (soft delete).
 * The central gate filters on revokedAt: null, so revocation takes effect on
 * the very next request. Idempotent.
 */
export async function DELETE(_req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const { error } = await requireAdminFresh();
  if (error) return error;

  try {
    const { id } = await ctx.params;

    const existing = await db.apiKey.findUnique({ where: { id }, select: { id: true, revokedAt: true } });
    if (!existing) {
      return NextResponse.json({ error: "API key not found." }, { status: 404 });
    }

    await db.apiKey.update({
      where: { id },
      data: { revokedAt: existing.revokedAt ?? new Date() },
    });

    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("DELETE /api/admin/api-keys/[id] failed:", err);
    return NextResponse.json({ error: "Failed to revoke API key." }, { status: 500 });
  }
}
