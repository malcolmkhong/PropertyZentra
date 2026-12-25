/**
 * [INPUT]: depends on requireAgent, getAgentAvailability/updateAgentAvailability and AppointmentError
 * [OUTPUT]: GET/PUT /api/agent/availability for the signed-in agent's viewing availability
 * [POS]: agent availability settings boundary; profile UI edits working hours, slot length, notice and days off
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */
import { serviceErrorBody } from "@/lib/core/validation";
import { NextRequest, NextResponse } from "next/server";
import { requireAgent } from "@/lib/auth/server/session";
import { AppointmentError, getAgentAvailability, updateAgentAvailability, type AvailabilityConfig } from "@/lib/services/appointments";
import { auditLog } from "@/lib/core/audit";

export const dynamic = "force-dynamic";

export async function GET() {
  const { user, error } = await requireAgent();
  if (error) return error;
  try {
    return NextResponse.json({ availability: await getAgentAvailability(user.id) });
  } catch (err) {
    const refused = serviceErrorBody(err);
    if (refused) return NextResponse.json(refused.body, { status: refused.status });
    return NextResponse.json({ error: "Could not load availability." }, { status: 500 });
  }
}

export async function PUT(req: NextRequest) {
  const { user, error } = await requireAgent();
  if (error) return error;
  try {
    const body = (await req.json().catch(() => null)) as Partial<AvailabilityConfig> | null;
    if (!body || typeof body !== "object") return NextResponse.json({ error: "Invalid request body." }, { status: 400 });
    const allowed: Partial<AvailabilityConfig> = {};
    for (const key of ["workingHours", "slotMinutes", "gapMinutes", "maxPerDay", "daysOff", "minNoticeMinutes", "maxDaysAhead"] as const) {
      if (body[key] !== undefined) (allowed as Record<string, unknown>)[key] = body[key];
    }
    const availability = await updateAgentAvailability(user.id, allowed);
    await auditLog({ source: "agent", action: "availability_update", message: "Agent updated viewing availability", meta: { agentId: user.id, availability } });
    return NextResponse.json({ availability });
  } catch (err) {
    const refused = serviceErrorBody(err);
    if (refused) return NextResponse.json(refused.body, { status: refused.status });
    console.error("PUT /api/agent/availability failed:", err);
    return NextResponse.json({ error: "Could not save availability." }, { status: 500 });
  }
}
