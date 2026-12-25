import { serviceErrorBody } from "@/lib/core/validation";
import { NextRequest, NextResponse } from "next/server";
import { requireVerifiedAgent } from "@/lib/auth/server/session";
import { EnquiryError, staffReply } from "@/lib/services/enquiries";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

/**
 * POST /api/agent/enquiries/[id]/messages — agent reply on own enquiry thread.
 * body: { body }
 * Replies to registered customers also create an in-portal notification (rules in services/enquiries).
 */
export async function POST(req: NextRequest, ctx: Ctx) {
  const { user, error } = await requireVerifiedAgent();
  if (error) return error;
  const { id } = await ctx.params;

  try {
    const payload = (await req.json().catch(() => null)) as { body?: string } | null;
    const message = await staffReply(id, payload?.body, { id: user.id, name: user.name, role: "AGENT" });
    return NextResponse.json({ id: message.id, createdAt: message.createdAt }, { status: 201 });
  } catch (err) {
    const refused = serviceErrorBody(err);
    if (refused) return NextResponse.json(refused.body, { status: refused.status });
    console.error("POST /api/agent/enquiries/[id]/messages failed:", err);
    return NextResponse.json({ error: "Failed to send your reply." }, { status: 500 });
  }
}
