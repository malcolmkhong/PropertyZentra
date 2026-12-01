import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireAdminFresh } from "@/lib/session";
import { applyCreditEvent } from "@/lib/credits";

export const dynamic = "force-dynamic";

// GET /api/admin/credits?q= — every account with its credit balance (sen),
// plus platform-wide totals for the summary strip.
export async function GET(req: NextRequest) {
  const { error } = await requireAdminFresh();
  if (error) return error;
  try {
    const q = req.nextUrl.searchParams.get("q")?.trim() ?? "";
    const users = await db.user.findMany({
      where: q ? { OR: [{ name: { contains: q } }, { email: { contains: q } }] } : undefined,
      orderBy: { createdAt: "asc" },
      select: { id: true, name: true, email: true, role: true, status: true, credits: true, createdAt: true },
    });
    const totalBalanceSen = users.reduce((sum, u) => sum + u.credits, 0);
    return NextResponse.json({ users, totalBalanceSen, userCount: users.length });
  } catch (e) {
    console.error("GET /api/admin/credits", e);
    return NextResponse.json({ error: "Failed to load credit accounts" }, { status: 500 });
  }
}

// POST /api/admin/credits — allocate / claw back credits for one account.
// body: { userId, delta } — integer sen, non-zero. Every change lands in the
// append-only ledger as ADMIN_ADJUST with the acting admin recorded.
export async function POST(req: NextRequest) {
  const { user, error } = await requireAdminFresh();
  if (error) return error;
  try {
    const body = (await req.json()) as { userId?: string; delta?: number; note?: string };
    const userId = body.userId;
    const delta = Math.round(Number(body.delta));
    if (!userId) return NextResponse.json({ error: "userId is required" }, { status: 400 });
    if (!Number.isInteger(delta) || delta === 0) {
      return NextResponse.json({ error: "delta must be a non-zero integer amount in sen" }, { status: 400 });
    }
    const target = await db.user.findUnique({ where: { id: userId }, select: { id: true, name: true, credits: true } });
    if (!target) return NextResponse.json({ error: "User not found" }, { status: 404 });
    if (target.credits + delta < 0) {
      return NextResponse.json({ error: `Adjustment would leave a negative balance (current ${(target.credits / 100).toFixed(2)} RM)` }, { status: 400 });
    }
    const { balanceAfter } = await applyCreditEvent({
      userId,
      delta,
      reason: "ADMIN_ADJUST",
      note: body.note?.trim() || undefined,
      actorId: user.id,
    });
    return NextResponse.json({ ok: true, userId, balanceSen: balanceAfter });
  } catch (e) {
    console.error("POST /api/admin/credits", e);
    return NextResponse.json({ error: "Adjustment failed" }, { status: 500 });
  }
}
