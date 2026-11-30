import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireAdminFresh } from "@/lib/session";

export const dynamic = "force-dynamic";

/**
 * POST /api/admin/api-subscriptions — grant / extend / cancel a paid API
 * subscription for a USER or AGENT account (ADMIN accounts are exempt and
 * never need one).
 *
 * Body:
 *   { action: "grant",  ownerEmail, months?: number (default 12), note?: string }
 *   { action: "cancel", ownerEmail }
 *
 * "grant" upserts: an existing ACTIVE subscription is extended from its
 * current expiry (or now, whichever is later). Expiry is checked live by the
 * gate, so expired accounts are rejected with 402 automatically.
 */
export async function POST(req: NextRequest) {
  const { error, user: admin } = await requireAdminFresh();
  if (error) return error;

  try {
    const body = (await req.json()) as {
      action?: string;
      ownerEmail?: string;
      months?: number;
      note?: string;
    };

    const ownerEmail = (body.ownerEmail || "").trim().toLowerCase();
    if (!ownerEmail) {
      return NextResponse.json({ error: "ownerEmail is required." }, { status: 400 });
    }

    const owner = await db.user.findUnique({
      where: { email: ownerEmail },
      select: { id: true, role: true, name: true },
    });
    if (!owner) {
      return NextResponse.json({ error: `No account found for ${ownerEmail}.` }, { status: 404 });
    }
    if (owner.role === "ADMIN") {
      return NextResponse.json(
        { error: "ADMIN accounts have unrestricted API access and never need a subscription." },
        { status: 400 },
      );
    }

    if (body.action === "cancel") {
      const existing = await db.apiSubscription.findUnique({ where: { ownerId: owner.id } });
      if (!existing) {
        return NextResponse.json({ error: "No subscription exists for this account." }, { status: 404 });
      }
      const updated = await db.apiSubscription.update({
        where: { ownerId: owner.id },
        data: { status: "CANCELLED" },
      });
      console.log(`[api-subscriptions] ${admin.email} cancelled subscription for ${ownerEmail}`);
      return NextResponse.json({ subscription: updated });
    }

    // Default action: grant / extend
    const months = Math.max(1, Math.min(60, Math.floor(body.months || 12)));
    const existing = await db.apiSubscription.findUnique({ where: { ownerId: owner.id } });
    const base =
      existing && existing.status === "ACTIVE" && existing.expiresAt.getTime() > Date.now()
        ? existing.expiresAt
        : new Date();
    const expiresAt = new Date(base);
    expiresAt.setMonth(expiresAt.getMonth() + months);

    const subscription = await db.apiSubscription.upsert({
      where: { ownerId: owner.id },
      create: {
        ownerType: owner.role,
        ownerId: owner.id,
        plan: "PRO",
        status: "ACTIVE",
        expiresAt,
        grantedBy: admin.id,
        note: body.note?.trim() || null,
      },
      update: {
        status: "ACTIVE",
        expiresAt,
        plan: "PRO",
        ownerType: owner.role,
        grantedBy: admin.id,
        ...(body.note?.trim() ? { note: body.note.trim() } : {}),
      },
    });

    console.log(`[api-subscriptions] ${admin.email} granted ${months} months for ${ownerEmail} (expires ${expiresAt.toISOString()})`);
    return NextResponse.json({ subscription });
  } catch (err) {
    console.error("POST /api/admin/api-subscriptions failed:", err);
    return NextResponse.json({ error: "Failed to update subscription." }, { status: 500 });
  }
}
