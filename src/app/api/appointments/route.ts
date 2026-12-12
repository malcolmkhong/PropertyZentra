import { NextRequest, NextResponse } from "next/server";
import { AppointmentError, requestViewing, type ViewingRequest } from "@/lib/services/appointments";

export const dynamic = "force-dynamic";

/**
 * POST /api/appointments — public viewing request (works for guests and
 * signed-in users). The record is owned by the listing's agent and linked to the
 * account whose email matches (rules in services/appointments).
 *
 * body: { propertyId, name, email, phone?, preferredAt (ISO), note? }
 * 201 -> { id }
 */
export async function POST(req: NextRequest) {
  try {
    const body = (await req.json().catch(() => null)) as ViewingRequest | null;
    if (!body || typeof body !== "object") {
      return NextResponse.json({ error: "Invalid request body." }, { status: 400 });
    }

    const { id } = await requestViewing(body);
    return NextResponse.json({ id }, { status: 201 });
  } catch (err) {
    if (err instanceof AppointmentError) return NextResponse.json({ error: err.message }, { status: err.status });
    console.error("POST /api/appointments failed:", err);
    return NextResponse.json({ error: "Failed to submit the viewing request. Please try again." }, { status: 500 });
  }
}
