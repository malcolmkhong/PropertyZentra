/**
 * [INPUT]: depends on admin auth, market-data write service and central error mapping
 * [OUTPUT]: PATCH and DELETE /api/admin/market-data/[id]
 * [POS]: admin market-data edit boundary; validation and writes live in src/lib/services/market-data.ts
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */
import { NextRequest, NextResponse } from "next/server";
import { requireAdminFresh } from "@/lib/auth/server/session";
import { deleteMarketStatistic, updateMarketStatistic } from "@/lib/services/market-data";
import { serviceErrorBody } from "@/lib/core/validation";

export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { user, error } = await requireAdminFresh();
  if (error) return error;
  const { id } = await params;
  try {
    const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
    if (!body) return NextResponse.json({ error: "Invalid JSON body", code: "INVALID_INPUT", stage: "input" }, { status: 400 });
    const item = await updateMarketStatistic(id, body, { id: user.id, name: user.name });
    return NextResponse.json({ item });
  } catch (err) {
    const refused = serviceErrorBody(err);
    if (refused) return NextResponse.json(refused.body, { status: refused.status });
    console.error("PATCH /api/admin/market-data/[id]", err);
    return NextResponse.json({ error: "Failed to update market data" }, { status: 500 });
  }
}

export async function DELETE(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { user, error } = await requireAdminFresh();
  if (error) return error;
  const { id } = await params;
  try {
    await deleteMarketStatistic(id, { id: user.id, name: user.name });
    return NextResponse.json({ ok: true });
  } catch (err) {
    const refused = serviceErrorBody(err);
    if (refused) return NextResponse.json(refused.body, { status: refused.status });
    console.error("DELETE /api/admin/market-data/[id]", err);
    return NextResponse.json({ error: "Failed to delete market data" }, { status: 500 });
  }
}
