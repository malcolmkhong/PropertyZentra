import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireAgent } from "@/lib/session";
import { notifyUser } from "@/lib/notify";
import { auditLog } from "@/lib/audit";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

const FLOW: Record<string, string[]> = {
  NEW: ["IN_PROGRESS", "RESOLVED"],
  IN_PROGRESS: ["RESOLVED", "NEW"],
  RESOLVED: ["IN_PROGRESS"],
};

/**
 * PATCH /api/agent/enquiries/[id] — lead status transitions on own inbox.
 * body: { status }
 */
export async function PATCH(req: NextRequest, ctx: Ctx) {
  const { user, error } = await requireAgent();
  if (error) return error;
  const { id } = await ctx.params;

  try {
    const body = (await req.json().catch(() => null)) as { status?: string } | null;
    const status = body?.status || "";

    const inquiry = await db.inquiry.findUnique({ where: { id }, select: { id: true, agentId: true, status: true, userId: true, name: true } });
    if (!inquiry) return NextResponse.json({ error: "Enquiry not found." }, { status: 404 });
    if (inquiry.agentId !== user.id) {
      return NextResponse.json({ error: "You can only manage enquiries directed to you." }, { status: 403 });
    }
    if (!FLOW[inquiry.status]?.includes(status)) {
      return NextResponse.json({ error: `Cannot change status from ${inquiry.status} to ${status}.` }, { status: 400 });
    }

    const updated = await db.inquiry.update({ where: { id }, data: { status }, select: { id: true, status: true } });

    await auditLog({
      source: "agent",
      action: "enquiry_status",
      message: `Enquiry ${id} moved to ${status}`,
      meta: { agentId: user.id, inquiryId: id, status },
    });

    return NextResponse.json({ ok: true, status: updated.status });
  } catch (err) {
    console.error("PATCH /api/agent/enquiries/[id] failed:", err);
    return NextResponse.json({ error: "Failed to update the enquiry." }, { status: 500 });
  }
}
