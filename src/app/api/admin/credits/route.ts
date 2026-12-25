import { serviceErrorBody } from "@/lib/core/validation";
import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/core/db";
import { requireAdminFresh } from "@/lib/auth/server/session";
import { CreditAdjustError, adminAdjustCredits } from "@/lib/payments/credits";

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
    const { userId, balanceAfter } = await adminAdjustCredits({ userId: body.userId, delta: body.delta, note: body.note, actorId: user.id });
    return NextResponse.json({ ok: true, userId, balanceSen: balanceAfter });
  } catch (e) {
    const refused = serviceErrorBody(e);
    if (refused) return NextResponse.json(refused.body, { status: refused.status });
    console.error("POST /api/admin/credits", e);
    return NextResponse.json({ error: "Adjustment failed" }, { status: 500 });
  }
}
