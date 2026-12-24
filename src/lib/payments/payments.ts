/**
 * Payment gateways — Stripe Checkout and iPay88 form-post integration for the
 * credits system. Both fulfil into the same PaymentOrder flow:
 *   create order (PENDING) -> gateway checkout -> signature-verified callback
 *   -> mark PAID + grant credits atomically (fulfillOrder, idempotent).
 *
 * Keys are configured in Admin -> Settings -> Credits & payments. When a
 * gateway is not configured the account UI shows a clear "not configured"
 * state instead of failing silently.
 */
import crypto from "crypto";
import { db } from "@/lib/core/db";
import { applyCreditEventInTransaction } from "@/lib/payments/credits";
import { getPostHogClient } from "@/lib/posthog-server";
import { postHogLog } from "@/lib/posthog-logs";

async function getSetting(key: string): Promise<string> {
  const row = await db.setting.findUnique({ where: { key }, select: { value: true } });
  return row?.value ?? "";
}

export type StripeConfig = { enabled: boolean; secretKey: string; publishableKey: string; webhookSecret: string };
export type Ipay88Config = {
  enabled: boolean;
  merchantCode: string;
  merchantKey: string;
  gatewayUrl: string;
  requeryUrl: string;
  sandbox: boolean;
};

export async function readStripeConfig(): Promise<StripeConfig> {
  const [enabled, secretKey, publishableKey, webhookSecret] = await Promise.all([
    getSetting("paymentsStripeEnabled"),
    getSetting("paymentsStripeSecretKey"),
    getSetting("paymentsStripePublishableKey"),
    getSetting("paymentsStripeWebhookSecret"),
  ]);
  return {
    enabled: enabled === "true" && !!secretKey.trim(),
    secretKey: secretKey.trim(),
    publishableKey: publishableKey.trim(),
    webhookSecret: webhookSecret.trim(),
  };
}

export async function readIpay88Config(): Promise<Ipay88Config> {
  const [enabled, merchantCode, merchantKey, sandbox] = await Promise.all([
    getSetting("paymentsIpay88Enabled"),
    getSetting("paymentsIpay88MerchantCode"),
    getSetting("paymentsIpay88MerchantKey"),
    getSetting("paymentsIpay88Sandbox"),
  ]);
  const isSandbox = sandbox !== "false"; // sandbox unless explicitly disabled
  return {
    enabled: enabled === "true" && !!merchantCode.trim() && !!merchantKey.trim(),
    merchantCode: merchantCode.trim(),
    merchantKey: merchantKey.trim(),
    // iPay88 endpoints differ between environments; defaults cover sandbox/production
    gatewayUrl: isSandbox
      ? "https://sandbox.ipay88.com.my/epay/payment.aspx"
      : "https://payment.ipay88.com.my/epay/payment.aspx",
    requeryUrl: isSandbox
      ? "https://sandbox.ipay88.com.my/epay/enquiry.aspx"
      : "https://payment.ipay88.com.my/epay/enquiry.aspx",
    sandbox: isSandbox,
  };
}

export async function gatewayStatus(): Promise<{ stripe: boolean; ipay88: boolean }> {
  const [stripe, ipay88] = await Promise.all([readStripeConfig(), readIpay88Config()]);
  return { stripe: stripe.enabled, ipay88: ipay88.enabled };
}

// ---------------------------------------------------------------------------
// Fulfilment (shared by both gateways) — idempotent
// ---------------------------------------------------------------------------

/** Records a fulfilled order. Analytics must never fail or stall the payment callback. */
async function captureCreditsPurchased(orderId: string): Promise<void> {
  try {
    const posthog = getPostHogClient();
    if (!posthog) return;
    const order = await db.paymentOrder.findUnique({
      where: { id: orderId },
      select: { userId: true, gateway: true, amountSen: true, creditsSen: true, currency: true },
    });
    if (!order) return;
    posthog.capture({
      distinctId: order.userId,
      event: "credits_purchased",
      properties: {
        gateway: order.gateway,
        amount_sen: order.amountSen,
        credits_sen: order.creditsSen,
        currency: order.currency,
      },
    });
    await posthog.flush().catch(() => {});
  } catch {
    // ignore
  }
}

export async function fulfillOrder(orderId: string, providerRef: string): Promise<{ fulfilled: boolean; alreadyPaid: boolean }> {
  const result = await fulfillOrderInTransaction(orderId, providerRef);
  postHogLog(result.fulfilled ? "info" : "warn", result.fulfilled ? "Payment order fulfilled" : "Payment order not fulfilled", {
    order_id: orderId,
    already_paid: result.alreadyPaid,
  });
  if (result.fulfilled) await captureCreditsPurchased(orderId);
  return result;
}

async function fulfillOrderInTransaction(orderId: string, providerRef: string): Promise<{ fulfilled: boolean; alreadyPaid: boolean }> {
  return db.$transaction(async (tx) => {
    const order = await tx.paymentOrder.findUnique({ where: { id: orderId } });
    if (!order) throw new Error("Order not found");
    if (order.status === "PAID") return { fulfilled: false, alreadyPaid: true };
    if (order.status !== "PENDING") return { fulfilled: false, alreadyPaid: false };

    // Conditional claim: two concurrent webhook deliveries produce one PAID transition and one credit grant.
    const claim = await tx.paymentOrder.updateMany({
      where: { id: orderId, status: "PENDING" },
      data: { status: "PAID", providerRef: providerRef.slice(0, 200), paidAt: new Date() },
    });
    if (claim.count !== 1) {
      const latest = await tx.paymentOrder.findUnique({ where: { id: orderId }, select: { status: true } });
      return { fulfilled: false, alreadyPaid: latest?.status === "PAID" };
    }

    await applyCreditEventInTransaction(tx, {
      userId: order.userId,
      delta: order.creditsSen,
      reason: "PURCHASE",
      note: `${order.gateway} purchase ${order.reference}`,
      orderId: order.id,
    });
    return { fulfilled: true, alreadyPaid: false };
  });
}

export async function markOrderFailed(orderId: string, note: string): Promise<void> {
  try {
    await db.paymentOrder.updateMany({
      where: { id: orderId, status: "PENDING" },
      data: { status: "FAILED", failureNote: note.slice(0, 300) },
    });
  } catch {
    // ignore
  }
}

// ---------------------------------------------------------------------------
// Stripe Checkout
// ---------------------------------------------------------------------------

export async function createStripeCheckout(args: { orderId: string; origin: string }): Promise<{ url: string }> {
  const config = await readStripeConfig();
  if (!config.enabled) throw new Error("Stripe is not configured — add the secret key in Admin → Settings → Credits & payments");
  const order = await db.paymentOrder.findUnique({ where: { id: args.orderId } });
  if (!order) throw new Error("Order not found");
  if (order.status !== "PENDING") throw new Error("This order is no longer pending");
  if (order.gateway !== "STRIPE") throw new Error("Order was created for a different gateway");

  const { Stripe } = await import("stripe");
  const stripe = new Stripe(config.secretKey);
  const session = await stripe.checkout.sessions.create({
    mode: "payment",
    currency: "myr",
    line_items: [
      {
        quantity: 1,
        price_data: {
          currency: "myr",
          unit_amount: order.amountSen, // MYR sen
          product_data: {
            name: `PropertyZentra credits — ${(order.creditsSen / 100).toFixed(2)}`,
            description: `Credits top-up for ${order.reference}`,
          },
        },
      },
    ],
    client_reference_id: order.id,
    metadata: { orderId: order.id },
    success_url: `${args.origin}/account/credits?paid=${order.id}`,
    cancel_url: `${args.origin}/account/credits?cancelled=${order.id}`,
  });
  await db.paymentOrder.update({ where: { id: order.id }, data: { providerRef: session.id } });
  return { url: session.url ?? "" };
}

// ---------------------------------------------------------------------------
// iPay88 — HMAC-SHA256 request signature + response verification
// ---------------------------------------------------------------------------

/** iPay88 request signature: HMAC-SHA256(key, MerchantCode & PaymentId & RefNo & Amount & Currency) */
export function ipay88RequestSignature(cfg: Ipay88Config, paymentId: string, refNo: string, amount: string, currency: string): string {
  const source = `${cfg.merchantCode}${paymentId}${refNo}${amount}${currency}`;
  return crypto.createHmac("sha256", cfg.merchantKey).update(source).digest("hex").toLowerCase();
}

/**
 * iPay88 response signature candidates. The response signature binds all five
 * request fields plus Status, so a callback cannot change Status without
 * invalidating the signature. XSignature is accepted with the same canonical form.
 */
export function ipay88VerifyResponse(
  cfg: Ipay88Config,
  p: Record<string, string>
): { ok: boolean; matched: string | null } {
  const source = `${p.MerchantCode ?? ""}${p.PaymentId ?? ""}${p.RefNo ?? ""}${p.Amount ?? ""}${p.Currency ?? ""}${p.Status ?? ""}`;
  const expected = crypto.createHmac("sha256", cfg.merchantKey).update(source).digest("hex").toLowerCase();
  const timingSafeEqualHex = (given: string) => {
    const a = Buffer.from(expected, "utf8");
    const b = Buffer.from(given.trim().toLowerCase(), "utf8");
    return a.length === b.length && crypto.timingSafeEqual(a, b);
  };
  if (p.Signature && timingSafeEqualHex(p.Signature)) return { ok: true, matched: "signature" };
  if (p.XSignature && timingSafeEqualHex(p.XSignature)) return { ok: true, matched: "xsignature" };
  return { ok: false, matched: null };
}

/** Compare a gateway amount string (major units, e.g. "123.50") with stored sen. */
export function ipay88AmountMatches(amount: string | undefined, amountSen: number): boolean {
  const value = Number.parseFloat((amount ?? "").trim());
  return Number.isFinite(value) && Math.round(value * 100) === amountSen;
}

export type Ipay88RequeryResult = { ok: boolean; raw: string | null; reason?: string };

export type Ipay88Request = {
  gatewayUrl: string;
  params: Record<string, string>;
};

/** Build the signed form-post payload for an iPay88 order. */
export async function createIpay88Request(args: { orderId: string; origin: string }): Promise<Ipay88Request> {
  const config = await readIpay88Config();
  if (!config.enabled) throw new Error("iPay88 is not configured — add the merchant code and key in Admin → Settings → Credits & payments");
  const order = await db.paymentOrder.findUnique({ where: { id: args.orderId }, include: { user: { select: { name: true, email: true, phone: true } } } });
  if (!order) throw new Error("Order not found");
  if (order.status !== "PENDING") throw new Error("This order is no longer pending");
  if (order.gateway !== "IPAY88") throw new Error("Order was created for a different gateway");

  const paymentId = "2"; // credit card (MOLPay/iPay88 standard payment id)
  const amount = (order.amountSen / 100).toFixed(2); // "123.50"
  const signature = ipay88RequestSignature(config, paymentId, order.reference, amount, order.currency);
  const params: Record<string, string> = {
    MerchantCode: config.merchantCode,
    PaymentId: paymentId,
    RefNo: order.reference.slice(0, 20),
    Amount: amount,
    Currency: order.currency,
    ProdDesc: `PropertyZentra credits ${(order.creditsSen / 100).toFixed(2)}`,
    UserName: order.user.name.slice(0, 100),
    UserEmail: order.user.email.slice(0, 100),
    UserContact: (order.user.phone ?? "").slice(0, 20),
    Remark: order.id,
    Lang: "UTF-8",
    Signature: signature,
    RedirectURL: `${args.origin}/account/credits?returned=${order.id}`,
    CallbackURL: `${args.origin}/api/webhooks/ipay88`,
    Timeout: "",
  };
  return { gatewayUrl: config.gatewayUrl, params };
}

/** Server-to-server requery as a secondary trust signal when signatures don't match. */
export async function ipay88Requery(refNo: string, amountSen: number, currency = "MYR"): Promise<Ipay88RequeryResult> {
  try {
    const config = await readIpay88Config();
    if (!config.enabled) return { ok: false, raw: null, reason: "not configured" };
    const amount = (amountSen / 100).toFixed(2);
    const url = `${config.requeryUrl}?MerchantCode=${encodeURIComponent(config.merchantCode)}&RefNo=${encodeURIComponent(refNo)}&Amount=${encodeURIComponent(amount)}`;
    const res = await fetch(url, { method: "GET", signal: AbortSignal.timeout(15000) });
    const text = (await res.text()).trim();
    if (!res.ok || !text) return { ok: false, raw: text || null, reason: "empty response" };
    // Accept JSON or a delimited line; require exact success token AND matching amount when present.
    let parts: string[] = [];
    try {
      const parsed = JSON.parse(text) as Record<string, unknown>;
      parts = Object.values(parsed).map((v) => String(v ?? ""));
      const status = String(parsed.Status ?? parsed.status ?? "").trim().toUpperCase();
      const okStatus = status === "00" || status === "1" || status === "SUCCESS" || status === "RECEIVEDOK";
      const amt = String(parsed.Amount ?? parsed.amount ?? "");
      const okAmount = amt ? ipay88AmountMatches(amt, amountSen) : false;
      const okCurrency = !parsed.Currency && !parsed.currency ? true : String(parsed.Currency ?? parsed.currency).toUpperCase() === currency.toUpperCase();
      if (okStatus && okAmount && okCurrency) return { ok: true, raw: text };
      return { ok: false, raw: text, reason: "status/amount mismatch" };
    } catch {
      parts = text.split(/[,\r\n|]+/).map((p) => p.trim()).filter(Boolean);
    }
    const upper = parts.map((p) => p.toUpperCase());
    const status = upper.find((p) => p === "00" || p === "1" || p === "SUCCESS" || p === "RECEIVEDOK");
    const amountToken = parts.find((p) => /^\d+(\.\d{1,2})?$/.test(p) && ipay88AmountMatches(p, amountSen) && p !== status);
    const currencyToken = upper.some((p) => p === currency.toUpperCase());
    if (status && amountToken && currencyToken) return { ok: true, raw: text };
    return { ok: false, raw: text, reason: "status/amount mismatch" };
  } catch {
    return { ok: false, raw: null, reason: "request failed" };
  }
}
