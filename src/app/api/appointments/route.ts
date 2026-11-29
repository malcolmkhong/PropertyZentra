import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getSessionUser } from "@/lib/session";
import { notifyUser } from "@/lib/notify";
import { auditLog } from "@/lib/audit";

export const dynamic = "force-dynamic";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const NAME_MIN = 2;
const NAME_MAX = 120;

/**
 * POST /api/appointments — public viewing request (works for guests and
 * signed-in users). The record is owned by the listing's agent.
 *
 * body: { propertyId, name, email, phone?, preferredAt (ISO), note? }
 * 201 -> { id }
 */
export async function POST(req: NextRequest) {
  try {
    const body = (await req.json().catch(() => null)) as {
      propertyId?: string;
      name?: string;
      email?: string;
      phone?: string;
      preferredAt?: string;
      note?: string;
    } | null;

    if (!body || typeof body !== "object") {
      return NextResponse.json({ error: "Invalid request body." }, { status: 400 });
    }

    const name = (body.name || "").trim();
    if (name.length < NAME_MIN || name.length > NAME_MAX) {
      return NextResponse.json({ error: "Please provide your full name." }, { status: 400 });
    }

    const email = (body.email || "").trim().toLowerCase();
    if (!EMAIL_RE.test(email)) {
      return NextResponse.json({ error: "Please provide a valid email address." }, { status: 400 });
    }

    const phone = (body.phone || "").trim() || null;
    if (phone && phone.length > 40) {
      return NextResponse.json({ error: "Phone number is too long." }, { status: 400 });
    }

    if (!body.propertyId || typeof body.propertyId !== "string") {
      return NextResponse.json({ error: "A property reference is required." }, { status: 400 });
    }

    const property = await db.property.findUnique({
      where: { id: body.propertyId },
      select: { id: true, title: true, agentId: true, status: true },
    });
    if (!property) {
      return NextResponse.json({ error: "This property was not found." }, { status: 400 });
    }
    if (property.status !== "ACTIVE") {
      return NextResponse.json({ error: "This listing is not currently accepting viewing requests." }, { status: 400 });
    }
    if (!property.agentId) {
      return NextResponse.json({ error: "This listing has no assigned agent yet. Please use the general enquiry form." }, { status: 400 });
    }

    const preferredAt = body.preferredAt ? new Date(body.preferredAt) : null;
    if (!preferredAt || Number.isNaN(preferredAt.getTime())) {
      return NextResponse.json({ error: "Please pick a preferred date and time for the viewing." }, { status: 400 });
    }
    const now = Date.now();
    if (preferredAt.getTime() < now) {
      return NextResponse.json({ error: "The preferred viewing time must be in the future." }, { status: 400 });
    }
    const maxAhead = now + 1000 * 60 * 60 * 24 * 120; // ~4 months ahead
    if (preferredAt.getTime() > maxAhead) {
      return NextResponse.json({ error: "Viewings can only be requested up to 4 months ahead." }, { status: 400 });
    }

    const note = (body.note || "").trim().slice(0, 1000) || null;

    // Link the request to the requester's account when emails match
    const sessionUser = await getSessionUser();
    let userId: string | null = null;
    if (sessionUser && sessionUser.email === email) {
      userId = sessionUser.id;
    } else {
      const owner = await db.user.findUnique({ where: { email }, select: { id: true } });
      userId = owner?.id ?? null;
    }

    const appointment = await db.appointment.create({
      data: {
        propertyId: property.id,
        agentId: property.agentId,
        userId,
        name,
        email,
        phone,
        preferredAt,
        note,
      },
      select: { id: true },
    });

    await notifyUser(property.agentId, {
      type: "APPOINTMENT",
      title: "New viewing request",
      body: `${name} requested a viewing of "${property.title}".`,
      link: "/agent/appointments",
    });

    await auditLog({
      source: "api",
      action: "appointment_create",
      message: "New viewing request submitted",
      meta: { appointmentId: appointment.id, propertyId: property.id, agentId: property.agentId, hasAccount: Boolean(userId) },
    });

    return NextResponse.json({ id: appointment.id }, { status: 201 });
  } catch (err) {
    console.error("POST /api/appointments failed:", err);
    return NextResponse.json({ error: "Failed to submit the viewing request. Please try again." }, { status: 500 });
  }
}
