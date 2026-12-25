import { serviceErrorBody } from "@/lib/core/validation";
import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/core/db";
import { requireVerifiedAgent } from "@/lib/auth/server/session";
import { LeadError, createLead } from "@/lib/services/leads";

export const dynamic = "force-dynamic";

/**
 * GET /api/agent/leads — the agent's OWN leads.
 * Ownership boundary: where agentId = session user (enforced in the query).
 */
export async function GET() {
  const { user, error } = await requireVerifiedAgent();
  if (error) return error;

  try {
    const leads = await db.lead.findMany({
      where: { agentId: user.id },
      orderBy: { updatedAt: "desc" },
    });
    return NextResponse.json({ leads });
  } catch (err) {
    console.error("GET /api/agent/leads failed:", err);
    return NextResponse.json({ error: "Failed to load your leads." }, { status: 500 });
  }
}

/**
 * POST /api/agent/leads — create a lead owned by the session agent (rules in services/leads).
 */
export async function POST(req: NextRequest) {
  const { user, error } = await requireVerifiedAgent();
  if (error) return error;

  try {
    const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
    if (!body) return NextResponse.json({ error: "Invalid request body." }, { status: 400 });

    const lead = await createLead(user.id, body, { id: user.id, email: user.email, role: "AGENT" });
    return NextResponse.json({ lead }, { status: 201 });
  } catch (err) {
    const refused = serviceErrorBody(err);
    if (refused) return NextResponse.json(refused.body, { status: refused.status });
    console.error("POST /api/agent/leads failed:", err);
    return NextResponse.json({ error: "Failed to create the lead." }, { status: 500 });
  }
}
