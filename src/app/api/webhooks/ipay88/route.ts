/**
 * [INPUT]: depends on iPay88 HMAC/requery verification, Prisma payment orders, fulfillOrder/markOrderFailed, notifyAdmins and recordComponentStatus
 * [OUTPUT]: POST /api/webhooks/ipay88 with the central error body (error, code, stage) and payments:ipay88 status outcomes
 * [POS]: iPay88 callback security boundary; signature/requery/amount/currency/merchant/ref checks remain local security rules and every outcome is recorded for admin status
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */
import { NextResponse } from "next/server";
import { db } from "@/lib/core/db";
import { readIpay88Config, ipay88VerifyResponse, ipay88AmountMatches, ipay88Requery, fulfillOrder, markOrderFailed } from "@/lib/payments/payments";
import { notifyAdmins } from "@/lib/notifications/notify";
import { recordComponentStatus } from "@/lib/core/validation";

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
    await recordComponentStatus({ id: "payments:ipay88", area: "Payments", label: "iPay88 callback", stage: "config", status: "disabled", enabled: false, message: "iPay88 callback not configured." });
    return NextResponse.json({ error: "iPay88 callback not configured", code: "GATEWAY_DISABLED", stage: "config" }, { status: 400 });
  }
  const raw = await req.text();
  const payload = parsePayload(new URLSearchParams(raw), raw);
  const refNo = payload.RefNo ?? "";
  const remark = payload.Remark ?? "";

  try {
    const order = await db.paymentOrder.findFirst({
      where: { OR: [{ reference: refNo }, { id: remark }, { reference: refNo && refNo.slice(0, 20) }] },
    });
    if (!order) {
      await recordComponentStatus({ id: "payments:ipay88", area: "Payments", label: "iPay88 callback", stage: "input", status: "failing", enabled: true, code: "ORDER_NOT_FOUND", message: `iPay88 callback referenced unknown order ${refNo || remark || "(blank)"}.` });
      return NextResponse.json({ received: true, note: "order not found" });
    }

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
    if (status !== "1") {
      await db.paymentOrder.update({
        where: { id: order.id },
        data: { failureNote: `Callback kept ${order.status} — unexpected Status="${status.slice(0, 20)}"` },
      });
      return NextResponse.json({ received: true, note: "status not success" });
    }
    const amountOk = ipay88AmountMatches(payload.Amount, order.amountSen);
    const currencyOk = (payload.Currency ?? "").toUpperCase() === order.currency.toUpperCase();
    const merchantOk = (payload.MerchantCode ?? "") === config.merchantCode;
    const refOk = (payload.RefNo ?? "").slice(0, 20) === order.reference.slice(0, 20) || payload.Remark === order.id;
    if (!amountOk || !currencyOk || !merchantOk || !refOk || order.gateway !== "IPAY88") {
      await recordComponentStatus({ id: "payments:ipay88", area: "Payments", label: "iPay88 callback", stage: "input", status: "failing", enabled: true, code: "VERIFICATION_MISMATCH", message: `Order ${order.reference}: callback verification mismatch.` });
      await db.paymentOrder.update({
        where: { id: order.id },
        data: { failureNote: `Callback rejected: amount=${payload.Amount ?? "?"}, currency=${payload.Currency ?? "?"}, merchant/ref mismatch`.slice(0, 300) },
      });
      await notifyAdmins("iPay88 callback rejected", `Order ${order.reference}: verification mismatch (kept ${order.status}).`, "/admin/credits");
      return NextResponse.json({ received: true, note: "verification mismatch" });
    }

    const verified = ipay88VerifyResponse(config, payload);
    if (verified.ok) {
      const result = await fulfillOrder(order.id, payload.TxnID ?? payload.EpiEqNo ?? refNo);
      await recordComponentStatus({ id: "payments:ipay88", area: "Payments", label: "iPay88 callback", stage: "execution", status: "ok", enabled: true, message: `iPay88 callback verified by signature for order ${order.reference}.` });
      if (result.fulfilled) {
        await notifyAdmins("Payment received (iPay88)", `Order ${order.reference} — +${(order.creditsSen / 100).toFixed(2)} credits`, "/admin/credits");
      }
      return NextResponse.json({ received: true, verified: "signature" });
    }

    // Signature mismatch -> requery the gateway before trusting anything.
    const requery = await ipay88Requery(order.reference, order.amountSen, order.currency);
    if (requery.ok) {
      const result = await fulfillOrder(order.id, payload.TxnID ?? refNo);
      await recordComponentStatus({ id: "payments:ipay88", area: "Payments", label: "iPay88 callback", stage: "execution", status: "ok", enabled: true, message: `iPay88 callback verified by requery for order ${order.reference}.` });
      if (result.fulfilled) {
        await notifyAdmins("Payment received (iPay88 requery)", `Order ${order.reference} — +${(order.creditsSen / 100).toFixed(2)} credits`, "/admin/credits");
      }
      return NextResponse.json({ received: true, verified: "requery" });
    }

    // Ambiguous: keep PENDING for manual review (visible in Admin → Credits → Payment orders).
    await recordComponentStatus({ id: "payments:ipay88", area: "Payments", label: "iPay88 callback", stage: "auth", status: "failing", enabled: true, code: "VERIFICATION_PENDING", message: `Order ${order.reference}: signature mismatch and requery ambiguous; kept pending review.` });
    await db.paymentOrder.update({
      where: { id: order.id },
      data: { failureNote: `Callback kept PENDING — signature mismatch${requery.raw ? `, requery="${requery.raw.slice(0, 80)}"` : ""}${requery.reason ? ` (${requery.reason})` : ""}`.slice(0, 300) },
    });
    await notifyAdmins("iPay88 callback needs review", `Order ${order.reference}: signature mismatch, kept PENDING. Raw payload stored on the order.`, "/admin/credits");
    return NextResponse.json({ received: true, verified: "pending-review" });
  } catch (e) {
    console.error("iPay88 callback handler error", e);
    await recordComponentStatus({ id: "payments:ipay88", area: "Payments", label: "iPay88 callback", stage: "execution", status: "failing", enabled: true, code: "HANDLER_ERROR", message: e instanceof Error ? e.message.slice(0, 300) : "iPay88 callback handler error." });
    return NextResponse.json({ error: "Handler error", code: "HANDLER_ERROR", stage: "execution" }, { status: 500 });
  }
}
