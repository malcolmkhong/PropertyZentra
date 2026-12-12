import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/core/db";
import { requireAdminFresh } from "@/lib/auth/server/session";
import { auditLog } from "@/lib/core/audit";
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
    return NextResponse.json({ ok: true });
  } catch (err) {
    return NextResponse.json(
      { error: errorMessage(err, "Failed to delete transaction") },
      { status: 500 }
    );
  }
}
