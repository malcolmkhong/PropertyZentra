import { serviceErrorBody } from "@/lib/core/validation";
import { NextRequest, NextResponse } from "next/server";
import { requireVerifiedAgent } from "@/lib/auth/server/session";
import { db } from "@/lib/core/db";
import {
  AppointmentError,
  markAppointmentNoShow,
  proposeAppointmentTime,
  respondToProposal,
  respondToViewing,
} from "@/lib/services/appointments";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

/**
 * PATCH /api/agent/appointments/[id] — manage a viewing request on own listing.
 * body:
 *   { status: "PROPOSED", proposedAt: ISO, reason }
 *   { status: "NO_SHOW" }
 *   { status: "SCHEDULED"|"DECLINED"|"COMPLETED"|"CANCELLED", reason?, responseNote? }
 * For a row already PROPOSED, SCHEDULED/DECLINED/CANCELLED respond to that proposal.
 */
export async function PATCH(req: NextRequest, ctx: Ctx) {
  const { user, error } = await requireVerifiedAgent();
  if (error) return error;
  const { id } = await ctx.params;

  try {
    const body = (await req.json().catch(() => null)) as {
      status?: string;
      proposedAt?: string;
      reason?: string;
      responseNote?: string;
      accept?: boolean;
    } | null;
    const status = body?.status ?? "";
    const actor = { id: user.id, role: "AGENT" as const };
    const current = await db.appointment.findFirst({
      where: { id, agentId: user.id, kind: "VIEWING" },
      select: { status: true },
    });
    if (!current) throw new AppointmentError("Viewing request not found.", 404);

    let result: { status: string };
    if (status === "PROPOSED") {
      result = await proposeAppointmentTime(id, {
        proposedAt: body?.proposedAt,
        reason: body?.reason ?? body?.responseNote,
      }, actor);
    } else if (status === "NO_SHOW") {
      result = await markAppointmentNoShow(id, actor);
    } else if (current.status === "PROPOSED" && (status === "SCHEDULED" || status === "DECLINED" || status === "CANCELLED")) {
      result = await respondToProposal(id, {
        accept: status === "SCHEDULED" ? true : false,
        status,
        reason: body?.reason ?? body?.responseNote,
      }, actor);
    } else {
      result = await respondToViewing(id, {
        status,
        reason: body?.reason,
        responseNote: body?.responseNote,
      }, actor);
    }
    return NextResponse.json({ ok: true, status: result.status });
  } catch (err) {
    const refused = serviceErrorBody(err);
    if (refused) return NextResponse.json(refused.body, { status: refused.status });
    console.error("PATCH /api/agent/appointments/[id] failed:", err);
    return NextResponse.json({ error: "Failed to update the viewing request." }, { status: 500 });
  }
}
