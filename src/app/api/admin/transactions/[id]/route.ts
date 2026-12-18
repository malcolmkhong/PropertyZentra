/**
 * [INPUT]: depends on admin auth, transaction delete and public cache invalidation
 * [OUTPUT]: DELETE admin transaction handler
 * [POS]: admin transaction delete route; invalidates the public market cache
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */
import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/core/db";
import { requireAdminFresh } from "@/lib/auth/server/session";
import { auditLog } from "@/lib/core/audit";
import { invalidatePublicCache, PUBLIC_CACHE_TAGS } from "@/lib/core/public-cache";
import { errorMessage } from "@/lib/core/api-client";

/** DELETE /api/admin/transactions/[id] */
export async function DELETE(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { user, error } = await requireAdminFresh();
  if (error) return error;
  const { id } = await params;

  try {
    const existing = await db.transaction.findUnique({
      where: { id },
      select: { id: true, date: true, price: true },
    });
    if (!existing) return NextResponse.json({ error: "Transaction not found" }, { status: 404 });

    await db.transaction.delete({ where: { id } });
    await auditLog({ source: "admin", action: "delete", message: `Transaction deleted by ${user.name}`, meta: { id, date: existing.date.toISOString(), price: existing.price } });
    invalidatePublicCache(PUBLIC_CACHE_TAGS.market);
    return NextResponse.json({ ok: true });
  } catch (err) {
    return NextResponse.json(
      { error: errorMessage(err, "Failed to delete transaction") },
      { status: 500 }
    );
  }
}
