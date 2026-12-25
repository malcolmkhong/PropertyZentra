import { serviceErrorBody } from "@/lib/core/validation";
import { NextRequest, NextResponse } from "next/server";
import { requireActiveUser } from "@/lib/auth/server/session";
import { EnquiryError, customerReply } from "@/lib/services/enquiries";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

/**
 * POST /api/account/enquiries/[id]/messages — user reply on own enquiry thread.
 * Notifies the responsible agent (rules in services/enquiries).
 */
export async function POST(req: NextRequest, ctx: Ctx) {
  const { user, error } = await requireActiveUser();
  if (error) return error;
  const { id } = await ctx.params;

  try {
    const payload = (await req.json().catch(() => null)) as { body?: string } | null;
    const message = await customerReply(id, payload?.body, { id: user.id, name: user.name, role: user.role === "ADMIN" ? "ADMIN" : "USER" });
    return NextResponse.json({ id: message.id, createdAt: message.createdAt }, { status: 201 });
  } catch (err) {
    const refused = serviceErrorBody(err);
    if (refused) return NextResponse.json(refused.body, { status: refused.status });
    console.error("POST /api/account/enquiries/[id]/messages failed:", err);
    return NextResponse.json({ error: "Failed to send your message." }, { status: 500 });
  }
}
