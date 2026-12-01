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
import { db } from "@/lib/db";
import { applyCreditEvent } from "@/lib/credits";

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

export async function fulfillOrder(orderId: string, providerRef: string): Promise<{ fulfilled: boolean; alreadyPaid: boolean }> {
  return db.$transaction(async (tx) => {
    const order = await tx.paymentOrder.findUnique({ where: { id: orderId } });
    if (!order) throw new Error("Order not found");
    if (order.status === "PAID") return { fulfilled: false, alreadyPaid: true };
    if (order.status !== "PENDING") return { fulfilled: false, alreadyPaid: false };

    await tx.paymentOrder.update({
      where: { id: orderId },
      data: { status: "PAID", providerRef: providerRef.slice(0, 200), paidAt: new Date() },
    });
    const user = await tx.user.findUnique({ where: { id: order.userId }, select: { credits: true } });
    if (!user) throw new Error("Order user not found");
    const next = user.credits + order.creditsSen;
    await tx.user.update({ where: { id: order.userId }, data: { credits: next } });
    await tx.creditTransaction.create({
      data: {
        userId: order.userId,
        delta: order.creditsSen,
        balanceAfter: next,
        reason: "PURCHASE",
        note: `${order.gateway} purchase ${order.reference}`,
        orderId: order.id,
      },
    });
    return { fulfilled: true, alreadyPaid: false };
  });
}

export async function markOrderFailed(orderId: string, note: string): Promise<void> {
  try {
    const order = await db.paymentOrder.findUnique({ where: { id: orderId } });
    if (!order || order.status !== "PENDING") return;
    await db.paymentOrder.update({ where: { id: orderId }, data: { status: "FAILED", failureNote: note.slice(0, 300) } });
  } catch {
    // ignore
  }
}

// ---------------------------------------------------------------------------
// Stripe Checkout
// ---------------------------------------------------------------------------

export async function createStripeCheckout(args: { orderId: string; origin: string }): Promise<{ url: string }> {
  const cfg = await readStripeConfig();
  if (!cfg.enabled) throw new Error("Stripe is not configured — add the secret key in Admin → Settings → Credits & payments");
  const order = await db.paymentOrder.findUnique({ where: { id: args.orderId } });
  if (!order) throw new Error("Order not found");
  if (order.status !== "PENDING") throw new Error("This order is no longer pending");
  if (order.gateway !== "STRIPE") throw new Error("Order was created for a different gateway");

  const { Stripe } = await import("stripe");
  const stripe = new Stripe(cfg.secretKey);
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
            name: `RumahIQ credits — ${(order.creditsSen / 100).toFixed(2)}`,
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
 * iPay88 response signature candidates. The spec's response uses the same five
 * fields plus Status; some environments append SignatureType or vary the amount
 * formatting. We verify the canonical form plus tolerant variants and always
 * keep the raw payload for audit.
 */
export function ipay88VerifyResponse(
  cfg: Ipay88Config,
  p: Record<string, string>
): { ok: boolean; matched: string | null } {
  const amount5 = p.Amount ?? "";
  const candidates = [
    `${p.MerchantCode}${p.PaymentId}${p.RefNo}${amount5}${p.Currency}${p.Status}`, // spec v2 (with status)
    `${p.MerchantCode}${p.PaymentId}${p.RefNo}${amount5}${p.Currency}`, // legacy (no status)
    `${p.MerchantCode}${p.PaymentId}${p.RefNo}${amount5}${p.Status}`, // legacy MY variant
    `${p.MerchantCode}${p.PaymentId}${p.RefNo}${amount5}`, // last resort
  ];
  const given = (p.Signature ?? "").toLowerCase();
  for (const source of candidates) {
    const mac = crypto.createHmac("sha256", cfg.merchantKey).update(source).digest("hex").toLowerCase();
    if (mac === given) return { ok: true, matched: "signature" };
  }
  const givenX = (p.XSignature ?? "").toLowerCase();
  if (givenX) {
    for (const source of candidates) {
      const mac = crypto.createHmac("sha256", cfg.merchantKey).update(source).digest("hex").toLowerCase();
      if (mac === givenX) return { ok: true, matched: "xsignature" };
    }
  }
  return { ok: false, matched: null };
}

export type Ipay88Request = {
  gatewayUrl: string;
  params: Record<string, string>;
};

/** Build the signed form-post payload for an iPay88 order. */
export async function createIpay88Request(args: { orderId: string; origin: string }): Promise<Ipay88Request> {
  const cfg = await readIpay88Config();
  if (!cfg.enabled) throw new Error("iPay88 is not configured — add the merchant code and key in Admin → Settings → Credits & payments");
  const order = await db.paymentOrder.findUnique({ where: { id: args.orderId }, include: { user: { select: { name: true, email: true, phone: true } } } });
  if (!order) throw new Error("Order not found");
  if (order.status !== "PENDING") throw new Error("This order is no longer pending");
  if (order.gateway !== "IPAY88") throw new Error("Order was created for a different gateway");

  const paymentId = "2"; // credit card (MOLPay/iPay88 standard payment id)
  const amount = (order.amountSen / 100).toFixed(2); // "123.50"
  const signature = ipay88RequestSignature(cfg, paymentId, order.reference, amount, order.currency);
  const params: Record<string, string> = {
    MerchantCode: cfg.merchantCode,
    PaymentId: paymentId,
    RefNo: order.reference.slice(0, 20),
    Amount: amount,
    Currency: order.currency,
    ProdDesc: `RumahIQ credits ${(order.creditsSen / 100).toFixed(2)}`,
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
  return { gatewayUrl: cfg.gatewayUrl, params };
}

/** Server-to-server requery as a secondary trust signal when signatures don't match. */
export async function ipay88Requery(refNo: string, amountSen: number): Promise<string | null> {
  try {
    const cfg = await readIpay88Config();
    if (!cfg.enabled) return null;
    const amount = (amountSen / 100).toFixed(2);
    const url = `${cfg.requeryUrl}?MerchantCode=${encodeURIComponent(cfg.merchantCode)}&RefNo=${encodeURIComponent(refNo)}&Amount=${encodeURIComponent(amount)}`;
    const res = await fetch(url, { method: "GET", signal: AbortSignal.timeout(15000) });
    const text = (await res.text()).trim();
    return text || null;
  } catch {
    return null;
  }
}
