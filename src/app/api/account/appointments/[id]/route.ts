import { serviceErrorBody } from "@/lib/core/validation";
import { NextRequest, NextResponse } from "next/server";
import { requireActiveUser } from "@/lib/auth/server/session";
import { db } from "@/lib/core/db";
import {
  AppointmentError,
  cancelOwnViewing,
  proposeAppointmentTime,
  respondToProposal,
} from "@/lib/services/appointments";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

/**
 * PATCH /api/account/appointments/[id] — requester actions on their own viewing.
 * body:
 *   { status: "CANCELLED", reason }
 *   { status: "PROPOSED", proposedAt: ISO, reason }
 *   { status: "SCHEDULED" | "DECLINED", reason? }  // respond to a PROPOSED time
 */
export async function PATCH(req: NextRequest, ctx: Ctx) {
  const { user, error } = await requireActiveUser();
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
    const actor = { id: user.id, role: "USER" as const };
    const current = await db.appointment.findFirst({
      where: { id, userId: user.id, kind: "VIEWING" },
      select: { status: true },
    });
    if (!current) throw new AppointmentError("Viewing request not found.", 404);

    let result: { status: string };
    if (status === "CANCELLED") {
      await cancelOwnViewing(id, status, actor, body?.reason ?? body?.responseNote);
      result = { status: "CANCELLED" };
    } else if (status === "PROPOSED") {
      result = await proposeAppointmentTime(id, {
        proposedAt: body?.proposedAt,
        reason: body?.reason ?? body?.responseNote,
      }, actor);
    } else if (current.status === "PROPOSED" && (status === "SCHEDULED" || status === "DECLINED")) {
      result = await respondToProposal(id, {
        accept: status === "SCHEDULED" ? true : false,
        status,
        reason: body?.reason ?? body?.responseNote,
      }, actor);
    } else {
      throw new AppointmentError("You can only cancel, propose a new time, or respond to a proposed time.");
    }
    return NextResponse.json({ ok: true, status: result.status });
  } catch (err) {
    const refused = serviceErrorBody(err);
    if (refused) return NextResponse.json(refused.body, { status: refused.status });
    console.error("PATCH /api/account/appointments/[id] failed:", err);
    return NextResponse.json({ error: "Failed to update the viewing request." }, { status: 500 });
  }
}
