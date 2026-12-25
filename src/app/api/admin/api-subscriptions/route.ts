import { serviceErrorBody } from "@/lib/core/validation";
import { NextRequest, NextResponse } from "next/server";
import { requireAdminFresh } from "@/lib/auth/server/session";
import { ApiSubscriptionError, changeApiSubscription } from "@/lib/services/api-subscriptions";

export const dynamic = "force-dynamic";

/**
 * POST /api/admin/api-subscriptions — grant / extend / cancel a paid API
 * subscription for a USER or AGENT account (rules in src/lib/services/api-subscriptions.ts).
 *
 * Body:
 *   { action: "grant",  ownerEmail, months?: number (default 12), note?: string }
 *   { action: "cancel", ownerEmail }
 *
 * Expiry is checked live by the gate, so expired accounts are rejected with 402 automatically.
 */
export async function POST(req: NextRequest) {
  const { error, user: admin } = await requireAdminFresh();
  if (error) return error;

  try {
    const body = (await req.json()) as { action?: string; ownerEmail?: string; months?: number; note?: string };
    const { subscription } = await changeApiSubscription(body, { id: admin.id, email: admin.email, name: admin.name });
    return NextResponse.json({ subscription });
  } catch (err) {
    const refused = serviceErrorBody(err);
    if (refused) return NextResponse.json(refused.body, { status: refused.status });
    console.error("POST /api/admin/api-subscriptions failed:", err);
    return NextResponse.json({ error: "Failed to update subscription." }, { status: 500 });
  }
}
