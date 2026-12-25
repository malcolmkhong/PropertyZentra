/**
 * [INPUT]: depends on admin auth, transaction delete service and central error mapping
 * [OUTPUT]: DELETE /api/admin/transactions/[id]
 * [POS]: admin transaction delete boundary; validation and writes live in src/lib/services/market-data.ts
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */
import { NextRequest, NextResponse } from "next/server";
import { requireAdminFresh } from "@/lib/auth/server/session";
import { deleteTransaction } from "@/lib/services/market-data";
import { serviceErrorBody } from "@/lib/core/validation";

export async function DELETE(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { user, error } = await requireAdminFresh();
  if (error) return error;
  const { id } = await params;
  try {
    await deleteTransaction(id, { id: user.id, name: user.name });
    return NextResponse.json({ ok: true });
  } catch (err) {
    const refused = serviceErrorBody(err);
    if (refused) return NextResponse.json(refused.body, { status: refused.status });
    console.error("DELETE /api/admin/transactions/[id]", err);
    return NextResponse.json({ error: "Failed to delete transaction" }, { status: 500 });
  }
}
