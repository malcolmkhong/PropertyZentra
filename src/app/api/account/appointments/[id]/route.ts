import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireActiveUser } from "@/lib/session";
import { notifyUser } from "@/lib/notify";
import { auditLog } from "@/lib/audit";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

/**
 * PATCH /api/account/appointments/[id] — the user may CANCEL their own
 * viewing request while it is REQUESTED or SCHEDULED.
 * body: { status: "CANCELLED" }
 */
export async function PATCH(req: NextRequest, ctx: Ctx) {
  const { user, error } = await requireActiveUser();
  if (error) return error;
  const { id } = await ctx.params;

  try {
    const body = (await req.json().catch(() => null)) as { status?: string } | null;
    if (body?.status !== "CANCELLED") {
      return NextResponse.json({ error: "Users can only cancel their own viewing requests." }, { status: 400 });
    }

    const appointment = await db.appointment.findUnique({
      where: { id },
      select: { id: true, userId: true, status: true, agentId: true, name: true },
    });
    if (!appointment) return NextResponse.json({ error: "Viewing request not found." }, { status: 404 });
    if (appointment.userId !== user.id) {
      return NextResponse.json({ error: "You can only cancel your own viewing requests." }, { status: 403 });
    }
    if (!["REQUESTED", "SCHEDULED"].includes(appointment.status)) {
      return NextResponse.json({ error: `A ${appointment.status.toLowerCase()} viewing can no longer be cancelled.` }, { status: 400 });
    }

    await db.appointment.update({
      where: { id },
      data: { status: "CANCELLED", respondedAt: new Date(), responseNote: "Cancelled by requester" },
    });

    await notifyUser(appointment.agentId, {
      type: "APPOINTMENT",
      title: "Viewing cancelled by requester",
      body: `${appointment.name} cancelled their viewing request.`,
      link: "/agent/appointments",
    });

    await auditLog({
      source: "api",
      action: "appointment_cancel",
      message: `Viewing request ${id} cancelled by requester`,
      meta: { userId: user.id, appointmentId: id },
    });

    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("PATCH /api/account/appointments/[id] failed:", err);
    return NextResponse.json({ error: "Failed to cancel the viewing request." }, { status: 500 });
  }
}
