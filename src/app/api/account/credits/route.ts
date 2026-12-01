import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireActiveUser } from "@/lib/session";
import { ensureWelcomeGrant, isCreditExempt, isCreditsEnabled } from "@/lib/credits";

export const dynamic = "force-dynamic";

// GET /api/account/credits — my balance + transaction history
export async function GET() {
  const { user, error } = await requireActiveUser();
  if (error) return error;
  try {
    await ensureWelcomeGrant(user.id);
    const me = await db.user.findUnique({ where: { id: user.id }, select: { credits: true, role: true } });
    const exempt = me ? await isCreditExempt(me.role) : false;
    const enabled = await isCreditsEnabled();
    const transactions = await db.creditTransaction.findMany({
      where: { userId: user.id },
      orderBy: { createdAt: "desc" },
      take: 50,
      select: { id: true, delta: true, balanceAfter: true, reason: true, note: true, createdAt: true },
    });
    return NextResponse.json({
      enabled,
      exempt,
      balanceSen: me?.credits ?? 0,
      transactions,
    });
  } catch (e) {
    console.error("GET /api/account/credits", e);
    return NextResponse.json({ error: "Failed to load credits" }, { status: 500 });
  }
}

// POST /api/account/credits — create a purchase order (used by Task 6 gateways)
// body: { creditsSen } — price derived from the credits package table
export async function POST(req: NextRequest) {
  const { user, error } = await requireActiveUser();
  if (error) return error;
  try {
    const body = (await req.json()) as { creditsSen?: number; gateway?: string };
    const creditsSen = Math.round(Number(body.creditsSen));
    const gateway = body.gateway === "IPAY88" ? "IPAY88" : "STRIPE";
    if (!Number.isInteger(creditsSen) || creditsSen < 100) {
      return NextResponse.json({ error: "creditsSen must be at least RM 1.00 (100)" }, { status: 400 });
    }
    // Credit packages are priced in settings (creditsPackagesSen: "1000:1500,5000:7000,10000:13000")
    // — sen:priceSen pairs. Fall back to 1:1 when no package matches.
    const pkgRow = await db.setting.findUnique({ where: { key: "creditsPackagesSen" } });
    const pkgs = (pkgRow?.value ?? "").split(",").map((p) => p.trim()).filter(Boolean);
    let priceSen = creditsSen;
    for (const p of pkgs) {
      const [c, price] = p.split(":").map((x) => Number(x));
      if (c === creditsSen && Number.isInteger(price) && price > 0) { priceSen = price; break; }
    }
    const reference = `RQ-${gateway === "STRIPE" ? "ST" : "IP"}-${Date.now().toString(36).toUpperCase()}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`;
    const order = await db.paymentOrder.create({
      data: { userId: user.id, gateway, reference, amountSen: priceSen, creditsSen, currency: "MYR", status: "PENDING" },
    });
    return NextResponse.json({ order: { id: order.id, reference: order.reference, amountSen: order.amountSen, creditsSen: order.creditsSen, gateway } });
  } catch (e) {
    console.error("POST /api/account/credits", e);
    return NextResponse.json({ error: "Failed to create order" }, { status: 500 });
  }
}
