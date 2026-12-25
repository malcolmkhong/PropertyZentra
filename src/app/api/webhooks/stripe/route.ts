/**
 * [INPUT]: depends on Stripe signature/config verification, Prisma payment orders, fulfillOrder/markOrderFailed, notifyAdmins and recordComponentStatus
 * [OUTPUT]: POST /api/webhooks/stripe with the central error body (error, code, stage) and payments:stripe status outcomes
 * [POS]: Stripe webhook security boundary; signature/amount/currency/order checks remain local security rules and every outcome is recorded for admin status
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */
import { NextResponse } from "next/server";
import type Stripe from "stripe";
import { db } from "@/lib/core/db";
import { readStripeConfig, fulfillOrder, markOrderFailed } from "@/lib/payments/payments";
import { notifyAdmins } from "@/lib/notifications/notify";
import { recordComponentStatus } from "@/lib/core/validation";

export const dynamic = "force-dynamic";

/**
 * POST /api/webhooks/stripe — Stripe Checkout webhook (checkout.session.completed,
 * checkout.session.async_payment_failed). Signature-verified with the configured
 * webhook secret; the raw payload is preserved on the order for audit.
 */
export async function POST(req: Request) {
  const config = await readStripeConfig();
  if (!config.enabled) {
    await recordComponentStatus({ id: "payments:stripe", area: "Payments", label: "Stripe webhook", stage: "config", status: "disabled", enabled: false, message: "Stripe webhook not configured." });
    return NextResponse.json({ error: "Stripe webhook not configured", code: "GATEWAY_DISABLED", stage: "config" }, { status: 400 });
  }
  const signature = req.headers.get("stripe-signature");
  if (!signature) {
    await recordComponentStatus({ id: "payments:stripe", area: "Payments", label: "Stripe webhook", stage: "input", status: "failing", enabled: true, code: "MISSING_SIGNATURE", message: "Stripe callback missing stripe-signature header." });
    return NextResponse.json({ error: "Missing stripe-signature header", code: "MISSING_SIGNATURE", stage: "input" }, { status: 400 });
  }

  let event: Stripe.Event;
  try {
    const raw = await req.text();
    const { Stripe } = await import("stripe");
    const stripe = new Stripe(config.secretKey);
    event = stripe.webhooks.constructEvent(raw, signature, config.webhookSecret);
  } catch (e) {
    console.error("Stripe webhook signature verification failed", e);
    await recordComponentStatus({ id: "payments:stripe", area: "Payments", label: "Stripe webhook", stage: "auth", status: "failing", enabled: true, code: "INVALID_SIGNATURE", message: "Stripe callback signature verification failed." });
    return NextResponse.json({ error: "Invalid signature", code: "INVALID_SIGNATURE", stage: "auth" }, { status: 400 });
  }

  try {
    if (event.type === "checkout.session.completed" || event.type === "checkout.session.async_payment_succeeded") {
      const session = event.data.object as Stripe.Checkout.Session;
      const orderId = session.metadata?.orderId ?? session.client_reference_id ?? "";
      if (!orderId) return NextResponse.json({ received: true, note: "no orderId" });
      const order = await db.paymentOrder.findUnique({ where: { id: orderId } });
      if (!order) return NextResponse.json({ received: true, note: "order not found" });
      const paid = session.payment_status === "paid";
      const amountOk = typeof session.amount_total === "number" && session.amount_total === order.amountSen;
      const currencyOk = (session.currency ?? "").toUpperCase() === order.currency.toUpperCase();
      const gatewayOk = order.gateway === "STRIPE";
      if (!paid || !amountOk || !currencyOk || !gatewayOk) {
        await recordComponentStatus({ id: "payments:stripe", area: "Payments", label: "Stripe webhook", stage: "input", status: "failing", enabled: true, code: "VERIFICATION_MISMATCH", message: `Order ${order.reference}: callback verification mismatch.` });
        await db.paymentOrder.update({
          where: { id: order.id },
          data: { failureNote: `Stripe callback rejected: payment_status=${session.payment_status ?? "unknown"}, amount=${session.amount_total ?? "?"}, currency=${session.currency ?? "?"}`.slice(0, 300) },
        });
        await notifyAdmins("Stripe callback rejected", `Order ${order.reference}: verification mismatch (kept ${order.status}).`, "/admin/credits");
        return NextResponse.json({ received: true, note: "verification mismatch" });
      }
      await db.paymentOrder.update({
        where: { id: order.id },
        data: { meta: JSON.stringify({ type: event.type, sessionId: session.id, amountTotal: session.amount_total, currency: session.currency }) },
      });
      const result = await fulfillOrder(order.id, session.id);
      await recordComponentStatus({ id: "payments:stripe", area: "Payments", label: "Stripe webhook", stage: "execution", status: "ok", enabled: true, message: `Stripe callback processed for order ${order.reference}.` });
      if (result.fulfilled) {
        await notifyAdmins("Payment received (Stripe)", `Order ${order.reference} — +${(order.creditsSen / 100).toFixed(2)} credits`, "/admin/credits");
      }
    } else if (event.type === "checkout.session.expired" || event.type === "checkout.session.async_payment_failed") {
      const session = event.data.object as Stripe.Checkout.Session;
      const orderId = session.metadata?.orderId ?? session.client_reference_id ?? "";
      if (orderId) await markOrderFailed(orderId, `${event.type}`);
    }
    return NextResponse.json({ received: true });
  } catch (e) {
    console.error("Stripe webhook handler error", e);
    await recordComponentStatus({ id: "payments:stripe", area: "Payments", label: "Stripe webhook", stage: "execution", status: "failing", enabled: true, code: "HANDLER_ERROR", message: e instanceof Error ? e.message.slice(0, 300) : "Stripe webhook handler error." });
    return NextResponse.json({ error: "Handler error", code: "HANDLER_ERROR", stage: "execution" }, { status: 500 });
  }
}
