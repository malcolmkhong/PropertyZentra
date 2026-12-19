/**
 * [INPUT]: depends on requireAdminFresh, Prisma PaymentOrder/User, fulfillOrder, applyCreditEventInTransaction and auditLog
 * [OUTPUT]: PATCH /api/admin/credits/orders/[id] with action mark_paid | mark_failed | refund
 * [POS]: admin payment-order review boundary; refunds reverse credits atomically and every action is audited
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */
import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/core/db";
import { requireAdminFresh } from "@/lib/auth/server/session";
import { auditLog } from "@/lib/core/audit";
import { fulfillOrder, markOrderFailed } from "@/lib/payments/payments";
import { applyCreditEventInTransaction } from "@/lib/payments/credits";

export const dynamic = "force-dynamic";

export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { user, error } = await requireAdminFresh();
  if (error) return error;
  const { id } = await params;

  try {
    const body = (await req.json().catch(() => null)) as { action?: unknown; note?: unknown } | null;
    const action = typeof body?.action === "string" ? body.action : "";
    const note = typeof body?.note === "string" ? body.note.trim().slice(0, 300) : "";
    const order = await db.paymentOrder.findUnique({ where: { id } });
    if (!order) return NextResponse.json({ error: "Payment order not found" }, { status: 404 });

    if (action === "mark_paid") {
      if (order.status !== "PENDING" && order.status !== "FAILED") {
        return NextResponse.json({ error: `Cannot mark a ${order.status} order as paid.` }, { status: 409 });
      }
      const result = await fulfillOrder(order.id, order.providerRef || `admin:${user.id}`);
      await auditLog({ source: "admin", action: "payment_order_mark_paid", message: `Payment order ${order.reference} marked paid by ${user.name}`, meta: { orderId: order.id, adminId: user.id, fulfilled: result.fulfilled, alreadyPaid: result.alreadyPaid, note } });
      return NextResponse.json({ ok: true, status: "PAID", ...result });
    }

    if (action === "mark_failed") {
      if (order.status === "PAID") return NextResponse.json({ error: "Paid orders must be refunded, not failed." }, { status: 409 });
      if (order.status !== "PENDING") return NextResponse.json({ error: `Cannot mark a ${order.status} order as failed.` }, { status: 409 });
      await markOrderFailed(order.id, note || `Marked failed by admin ${user.name}`);
      await auditLog({ source: "admin", action: "payment_order_mark_failed", message: `Payment order ${order.reference} marked failed by ${user.name}`, meta: { orderId: order.id, adminId: user.id, note } });
      return NextResponse.json({ ok: true, status: "FAILED" });
    }

    if (action === "refund") {
      if (order.status !== "PAID") return NextResponse.json({ error: `Only paid orders can be refunded (current: ${order.status}).` }, { status: 409 });
      await db.$transaction(async (tx) => {
        const claim = await tx.paymentOrder.updateMany({
          where: { id: order.id, status: "PAID" },
          data: { status: "REFUNDED", failureNote: (note || `Refunded by admin ${user.name}`).slice(0, 300) },
        });
        if (claim.count !== 1) throw new Error("ORDER_NOT_PAID");
        await applyCreditEventInTransaction(tx, {
          userId: order.userId,
          delta: -order.creditsSen,
          reason: "REFUND",
          note: note || `Refund for ${order.reference}`,
          orderId: order.id,
          actorId: user.id,
        });
      });
      await auditLog({ source: "admin", action: "payment_order_refund", message: `Payment order ${order.reference} refunded by ${user.name}`, meta: { orderId: order.id, adminId: user.id, creditsSen: order.creditsSen, note } });
      return NextResponse.json({ ok: true, status: "REFUNDED" });
    }

    return NextResponse.json({ error: "action must be mark_paid, mark_failed or refund" }, { status: 400 });
  } catch (err) {
    if (err instanceof Error && (err.message === "ORDER_NOT_PAID" || err.message === "Insufficient credit balance")) {
      return NextResponse.json({ error: err.message === "Insufficient credit balance" ? "The account no longer has enough credits to refund this order." : "The order status changed; reload and try again." }, { status: 409 });
    }
    console.error("PATCH /api/admin/credits/orders/[id] failed:", err);
    return NextResponse.json({ error: "Failed to update the payment order." }, { status: 500 });
  }
}
