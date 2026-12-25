import { serviceErrorBody } from "@/lib/core/validation";
import { NextRequest, NextResponse } from "next/server";
import { requireActiveUser } from "@/lib/auth/server/session";
import { db } from "@/lib/core/db";
import { AppointmentError, getAgentAvailability, listAvailableSlots } from "@/lib/services/appointments";
import { auditLog } from "@/lib/core/audit";
import { formatDateTime, malaysiaIsoDate } from "@/lib/core/format";

export const dynamic = "force-dynamic";

const HOLD_MS = 10 * 60 * 1000;
const MINUTE_MS = 60 * 1000;
const text = (value: unknown) => (typeof value === "string" ? value.trim() : "");

/**
 * POST /api/appointments/holds — reserve an agent slot for 10 minutes while the
 * visitor fills the viewing form. The hold is consumed by requestViewing and
 * re-checked against availability/conflicts at submit time.
 * body: { agentId?, propertyId?, startsAt (ISO) }
 */
export async function POST(req: NextRequest) {
  const { user, error } = await requireActiveUser();
  if (error) return error;

  try {
    const body = (await req.json().catch(() => null)) as { agentId?: string; propertyId?: string; startsAt?: string } | null;
    if (!body || typeof body !== "object") throw new AppointmentError("Invalid request body.");

    let agentId = text(body.agentId);
    const propertyId = text(body.propertyId);
    if (!agentId && propertyId) {
      const property = await db.property.findUnique({
        where: { id: propertyId },
        select: { agentId: true, status: true },
      });
      if (!property || property.status !== "ACTIVE" || !property.agentId) {
        throw new AppointmentError("This listing is not currently accepting viewing requests.");
      }
      agentId = property.agentId;
    }
    if (!agentId) throw new AppointmentError("An agent or property reference is required.");

    const startsAt = new Date(text(body.startsAt));
    if (Number.isNaN(startsAt.getTime()) || startsAt.getTime() <= Date.now()) {
      throw new AppointmentError("Please choose a future viewing time.");
    }

    const availability = await getAgentAvailability(agentId);
    const date = malaysiaIsoDate(startsAt);
    const slots = await listAvailableSlots({ agentId, date, propertyId: propertyId || undefined });
    const slot = slots.find((s) => new Date(s.start).getTime() === startsAt.getTime() && s.available);
    if (!slot) throw new AppointmentError(`This time is no longer available (checked ${formatDateTime(startsAt)}).`, 409);

    const endsAt = new Date(startsAt.getTime() + availability.slotMinutes * MINUTE_MS);
    const expiresAt = new Date(Date.now() + HOLD_MS);
    const hold = await db.$transaction(async (tx) => {
      await tx.appointmentHold.deleteMany({ where: { userId: user.id, agentId, startsAt } });
      return tx.appointmentHold.create({
        data: { userId: user.id, agentId, startsAt, endsAt, expiresAt },
        select: { id: true, startsAt: true, endsAt: true, expiresAt: true },
      });
    });

    await auditLog({
      source: "api",
      action: "appointment_hold_create",
      message: `Viewing slot held for agent ${agentId}`,
      meta: { holdId: hold.id, userId: user.id, agentId, propertyId: propertyId || null, startsAt: startsAt.toISOString() },
    });
    return NextResponse.json({
      ok: true,
      id: hold.id,
      startsAt: hold.startsAt.toISOString(),
      endsAt: hold.endsAt.toISOString(),
      expiresAt: hold.expiresAt.toISOString(),
    }, { status: 201 });
  } catch (err) {
    const refused = serviceErrorBody(err);
    if (refused) return NextResponse.json(refused.body, { status: refused.status });
    console.error("POST /api/appointments/holds failed:", err);
    return NextResponse.json({ error: "Failed to hold the viewing slot. Please try again." }, { status: 500 });
  }
}
