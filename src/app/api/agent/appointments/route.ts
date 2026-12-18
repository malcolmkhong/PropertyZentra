import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/core/db";
import { requireVerifiedAgent } from "@/lib/auth/server/session";

export const dynamic = "force-dynamic";

/**
 * GET /api/agent/appointments — viewing requests on the agent's own listings.
 * Query: ?status=REQUESTED|SCHEDULED|COMPLETED|CANCELLED|DECLINED
 */
export async function GET(req: NextRequest) {
  const { user, error } = await requireVerifiedAgent();
  if (error) return error;

  try {
    const status = req.nextUrl.searchParams.get("status");
    const where: { agentId: string; status?: string } = { agentId: user.id };
    if (status && ["REQUESTED", "SCHEDULED", "COMPLETED", "CANCELLED", "DECLINED"].includes(status)) {
      where.status = status;
    }

    const appointments = await db.appointment.findMany({
      where,
      orderBy: { preferredAt: "asc" },
      select: {
        id: true,
        name: true,
        email: true,
        phone: true,
        preferredAt: true,
        note: true,
        status: true,
        responseNote: true,
        createdAt: true,
        userId: true,
        property: { select: { id: true, slug: true, title: true } },
      },
    });

    const counts = await db.appointment.groupBy({
      by: ["status"],
      where: { agentId: user.id },
      _count: { _all: true },
    });

    return NextResponse.json({
      appointments,
      counts: Object.fromEntries(counts.map((c) => [c.status, c._count._all])),
    });
  } catch (err) {
    console.error("GET /api/agent/appointments failed:", err);
    return NextResponse.json({ error: "Failed to load viewing requests." }, { status: 500 });
  }
}
