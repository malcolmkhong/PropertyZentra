import { NextRequest, NextResponse } from "next/server";
import { requireVerifiedAgent } from "@/lib/auth/server/session";
import { EnquiryError, updateEnquiry } from "@/lib/services/enquiries";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

/**
 * PATCH /api/agent/enquiries/[id] — lead status transitions on own inbox (flow in services/enquiries).
 * body: { status }
 */
export async function PATCH(req: NextRequest, ctx: Ctx) {
  const { user, error } = await requireVerifiedAgent();
  if (error) return error;
  const { id } = await ctx.params;

  try {
    const body = (await req.json().catch(() => null)) as { status?: string } | null;
    const { status } = await updateEnquiry(id, { status: body?.status || "" }, { id: user.id, name: user.name, role: "AGENT" });
    return NextResponse.json({ ok: true, status });
  } catch (err) {
    if (err instanceof EnquiryError) return NextResponse.json({ error: err.message }, { status: err.status });
    console.error("PATCH /api/agent/enquiries/[id] failed:", err);
    return NextResponse.json({ error: "Failed to update the enquiry." }, { status: 500 });
  }
}
