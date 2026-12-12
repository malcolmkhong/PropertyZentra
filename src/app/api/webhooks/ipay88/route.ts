import { NextResponse } from "next/server";
import { db } from "@/lib/core/db";
import { readIpay88Config, ipay88VerifyResponse, ipay88Requery, fulfillOrder, markOrderFailed } from "@/lib/payments/payments";
import { notifyAdmins } from "@/lib/notifications/notify";

export const dynamic = "force-dynamic";

/**
 * POST /api/webhooks/ipay88 — iPay88 backend callback (form-encoded POST).
 * The raw callback payload is preserved unmodified on the order (audit).
 * Trust requires a matching HMAC signature; when the signature does not match
 * (environment formatting differences) we fall back to a server-to-server
 * requery and only fulfil on a definitive success response. Ambiguous results
 * keep the order PENDING with a failure note for manual review.
 */
function parsePayload(form: URLSearchParams, body: string): Record<string, string> {
  const p: Record<string, string> = {};
  form.forEach((v, k) => { p[k] = v; });
  // some deployments send JSON — accept that too
  if (Object.keys(p).length === 0 && body.startsWith("{")) {
    try { Object.assign(p, JSON.parse(body) as Record<string, string>); } catch { /* ignore */ }
  }
  return p;
}

export async function POST(req: Request) {
  const config = await readIpay88Config();
  if (!config.enabled) {
    return NextResponse.json({ error: "iPay88 callback not configured" }, { status: 400 });
  }
  const raw = await req.text();
  const payload = parsePayload(new URLSearchParams(raw), raw);
  const refNo = payload.RefNo ?? "";
  const remark = payload.Remark ?? "";

  try {
    const order = await db.paymentOrder.findFirst({
      where: { OR: [{ reference: refNo }, { id: remark }, { reference: refNo && refNo.slice(0, 20) }] },
    });
    if (!order) return NextResponse.json({ received: true, note: "order not found" });

    // Preserve the raw payload unmodified for audit (never simplify).
    await db.paymentOrder.update({
      where: { id: order.id },
      data: { meta: JSON.stringify({ raw: payload, receivedAt: new Date().toISOString() }) },
    });

    const status = (payload.Status ?? "").trim(); // "1" = success, "0" = failed
    if (status === "0") {
      await markOrderFailed(order.id, payload.ErrDesc || "Gateway reported failure (Status=0)");
      return NextResponse.json({ received: true, note: "failed" });
    }

    const verified = ipay88VerifyResponse(config, payload);
    if (verified.ok) {
      const result = await fulfillOrder(order.id, payload.TxnID ?? payload.EpiEqNo ?? refNo);
      if (result.fulfilled) {
        await notifyAdmins("Payment received (iPay88)", `Order ${order.reference} — +${(order.creditsSen / 100).toFixed(2)} credits`, "/admin/credits");
      }
      return NextResponse.json({ received: true, verified: "signature" });
    }

    // Signature mismatch -> requery the gateway before trusting anything.
    const requery = await ipay88Requery(order.reference, order.amountSen);
    if (requery && /00|RECEIVEDOK|SUCCESS/i.test(requery)) {
      const result = await fulfillOrder(order.id, payload.TxnID ?? refNo);
      if (result.fulfilled) {
        await notifyAdmins("Payment received (iPay88 requery)", `Order ${order.reference} — +${(order.creditsSen / 100).toFixed(2)} credits`, "/admin/credits");
      }
      return NextResponse.json({ received: true, verified: "requery" });
    }

    // Ambiguous: keep PENDING for manual review (visible in Admin → Credits → Payment orders).
    await db.paymentOrder.update({
      where: { id: order.id },
      data: { failureNote: `Callback kept PENDING — signature mismatch${requery ? `, requery="${requery.slice(0, 80)}"` : ""}` },
    });
    await notifyAdmins("iPay88 callback needs review", `Order ${order.reference}: signature mismatch, kept PENDING. Raw payload stored on the order.`, "/admin/credits");
    return NextResponse.json({ received: true, verified: "pending-review" });
  } catch (e) {
    console.error("iPay88 callback handler error", e);
    return NextResponse.json({ error: "Handler error" }, { status: 500 });
  }
}
