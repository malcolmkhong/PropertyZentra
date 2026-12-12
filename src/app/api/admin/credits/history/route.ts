import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/core/db";
import { requireAdminFresh } from "@/lib/auth/server/session";

export const dynamic = "force-dynamic";

// GET /api/admin/credits/history — recent credit transactions + payment orders
export async function GET(req: NextRequest) {
  const { error } = await requireAdminFresh();
  if (error) return error;
  try {
    const userId = req.nextUrl.searchParams.get("userId") ?? undefined;
    const [transactions, orders] = await Promise.all([
      db.creditTransaction.findMany({
        where: userId ? { userId } : undefined,
        orderBy: { createdAt: "desc" },
        take: 60,
        select: {
          id: true, userId: true, delta: true, balanceAfter: true, reason: true,
          note: true, orderId: true, createdAt: true,
          user: { select: { name: true, email: true, role: true } },
        },
      }),
      db.paymentOrder.findMany({
        where: userId ? { userId } : undefined,
        orderBy: { createdAt: "desc" },
        take: 60,
        select: {
          id: true, gateway: true, reference: true, amountSen: true, creditsSen: true,
          status: true, providerRef: true, failureNote: true, createdAt: true, paidAt: true,
          user: { select: { name: true, email: true, role: true } },
        },
      }),
    ]);
    return NextResponse.json({ transactions, orders });
  } catch (e) {
    console.error("GET /api/admin/credits/history", e);
    return NextResponse.json({ error: "Failed to load credit history" }, { status: 500 });
  }
}
