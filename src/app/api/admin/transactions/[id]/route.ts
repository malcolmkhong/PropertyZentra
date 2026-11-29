import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireAdminFresh } from "@/lib/session";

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
    await db.systemLog.create({
      data: {
        level: "AUDIT",
        source: "admin",
        action: "delete",
        message: `Transaction deleted by ${user.name}`,
        meta: JSON.stringify({ id, date: existing.date.toISOString(), price: existing.price }),
      },
    });
    return NextResponse.json({ ok: true });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to delete transaction" },
      { status: 500 }
    );
  }
}
