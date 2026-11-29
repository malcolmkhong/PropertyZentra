import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireAgent } from "@/lib/session";
import { notifyUser } from "@/lib/notify";
import { auditLog } from "@/lib/audit";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

const TRANSITIONS: Record<string, string[]> = {
  REQUESTED: ["SCHEDULED", "DECLINED"],
  SCHEDULED: ["COMPLETED", "CANCELLED"],
};

/**
 * PATCH /api/agent/appointments/[id] — manage a viewing request on own listing.
 * body: { status: SCHEDULED|DECLINED|COMPLETED|CANCELLED, responseNote? }
 */
export async function PATCH(req: NextRequest, ctx: Ctx) {
  const { user, error } = await requireAgent();
  if (error) return error;
  const { id } = await ctx.params;

  try {
    const body = (await req.json().catch(() => null)) as { status?: string; responseNote?: string } | null;
    const status = body?.status || "";
    const responseNote = (body?.responseNote || "").trim().slice(0, 1000) || null;

    const appointment = await db.appointment.findUnique({
      where: { id },
      select: { id: true, agentId: true, status: true, userId: true, name: true, propertyId: true, preferredAt: true },
    });
    if (!appointment) return NextResponse.json({ error: "Viewing request not found." }, { status: 404 });
    if (appointment.agentId !== user.id) {
      return NextResponse.json({ error: "You can only manage viewing requests on your own listings." }, { status: 403 });
    }

    if (!TRANSITIONS[appointment.status]?.includes(status)) {
      return NextResponse.json(
        { error: `Cannot change status from ${appointment.status} to ${status}.` },
        { status: 400 }
      );
    }

    // scheduling requires a valid upcoming slot (the requested preferredAt is the slot)
    if (status === "SCHEDULED" && new Date(appointment.preferredAt).getTime() < Date.now()) {
      return NextResponse.json(
        { error: "The requested slot is in the past. Ask the requester to submit a new request with a later time." },
        { status: 400 }
      );
    }

    const updated = await db.appointment.update({
      where: { id },
      data: { status, responseNote, respondedAt: new Date() },
      select: { id: true, status: true },
    });

    if (appointment.userId) {
      await notifyUser(appointment.userId, {
        type: "APPOINTMENT",
        title:
          status === "SCHEDULED" ? "Viewing confirmed" :
          status === "DECLINED" ? "Viewing request declined" :
          status === "COMPLETED" ? "Viewing completed" : "Viewing cancelled",
        body: responseNote || "Your viewing request status was updated.",
        link: "/account/viewings",
      });
    }

    await auditLog({
      source: "agent",
      action: "appointment_status",
      message: `Viewing request ${id} moved to ${status}`,
      meta: { agentId: user.id, appointmentId: id, status },
    });

    return NextResponse.json({ ok: true, status: updated.status });
  } catch (err) {
    console.error("PATCH /api/agent/appointments/[id] failed:", err);
    return NextResponse.json({ error: "Failed to update the viewing request." }, { status: 500 });
  }
}
