import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/core/db";
import { requireActiveUser } from "@/lib/auth/server/session";
import { createIpay88Request, createStripeCheckout, gatewayStatus } from "@/lib/payments/payments";
import { errorMessage } from "@/lib/core/api-client";

export const dynamic = "force-dynamic";

// POST /api/account/credits/checkout — { orderId }
// STRIPE  -> { type: "STRIPE", url } (redirect)
// IPAY88  -> { type: "IPAY88", gatewayUrl, params } (client auto-form-post)
export async function POST(req: NextRequest) {
  const { user, error } = await requireActiveUser();
  if (error) return error;
  try {
    const body = (await req.json()) as { orderId?: string };
    if (!body.orderId) return NextResponse.json({ error: "orderId is required" }, { status: 400 });
    const order = await db.paymentOrder.findUnique({ where: { id: body.orderId } });
    if (!order || order.userId !== user.id) return NextResponse.json({ error: "Order not found" }, { status: 404 });
    if (order.status !== "PENDING") return NextResponse.json({ error: "This order is no longer pending" }, { status: 409 });

    const status = await gatewayStatus();
    if (order.gateway === "STRIPE" && !status.stripe) {
      return NextResponse.json({ error: "Stripe is not configured yet — an admin must add the keys in Settings → Credits & payments" }, { status: 400 });
    }
    if (order.gateway === "IPAY88" && !status.ipay88) {
      return NextResponse.json({ error: "iPay88 is not configured yet — an admin must add the merchant credentials in Settings → Credits & payments" }, { status: 400 });
    }

    const origin = req.nextUrl.origin;
    if (order.gateway === "STRIPE") {
      const { url } = await createStripeCheckout({ orderId: order.id, origin });
      if (!url) return NextResponse.json({ error: "Stripe did not return a checkout URL" }, { status: 502 });
      return NextResponse.json({ type: "STRIPE", url });
    }
    const request = await createIpay88Request({ orderId: order.id, origin });
    return NextResponse.json({ type: "IPAY88", gatewayUrl: request.gatewayUrl, params: request.params });
  } catch (e) {
    const msg = errorMessage(e, "Checkout failed");
    console.error("POST /api/account/credits/checkout", e);
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
