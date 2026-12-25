import { serviceErrorBody } from "@/lib/core/validation";
import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/core/db";
import { requireVerifiedAgent } from "@/lib/auth/server/session";
import { auditLog } from "@/lib/core/audit";
import { LeadError, updateLead } from "@/lib/services/leads";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

/**
 * GET /api/agent/leads/[id] — fetch an OWN lead.
 * Ownership boundary: lead.agentId must equal the session agent.
 */
export async function GET(_req: NextRequest, ctx: Ctx) {
  const { user, error } = await requireVerifiedAgent();
  if (error) return error;
  const { id } = await ctx.params;

  try {
    const lead = await db.lead.findUnique({ where: { id } });
    if (!lead) return NextResponse.json({ error: "Lead not found." }, { status: 404 });
    if (lead.agentId !== user.id) {
      return NextResponse.json({ error: "You can only access your own leads." }, { status: 403 });
    }
    return NextResponse.json({ lead });
  } catch (err) {
    console.error("GET /api/agent/leads/[id] failed:", err);
    return NextResponse.json({ error: "Failed to load the lead." }, { status: 500 });
  }
}

/**
 * PATCH /api/agent/leads/[id] — update an OWN lead (fields and/or status; rules in services/leads).
 * Ownership boundary: lead.agentId must equal the session agent.
 */
export async function PATCH(req: NextRequest, ctx: Ctx) {
  const { user, error } = await requireVerifiedAgent();
  if (error) return error;
  const { id } = await ctx.params;

  try {
    const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
    if (!body) return NextResponse.json({ error: "Invalid request body." }, { status: 400 });

    const { lead } = await updateLead(id, body, { id: user.id, email: user.email, role: "AGENT" });
    return NextResponse.json({ lead });
  } catch (err) {
    const refused = serviceErrorBody(err);
    if (refused) return NextResponse.json(refused.body, { status: refused.status });
    console.error("PATCH /api/agent/leads/[id] failed:", err);
    return NextResponse.json({ error: "Failed to update the lead." }, { status: 500 });
  }
}

/**
 * DELETE /api/agent/leads/[id] — remove an OWN lead.
 */
export async function DELETE(_req: NextRequest, ctx: Ctx) {
  const { user, error } = await requireVerifiedAgent();
  if (error) return error;
  const { id } = await ctx.params;

  try {
    const lead = await db.lead.findUnique({ where: { id } });
    if (!lead) return NextResponse.json({ error: "Lead not found." }, { status: 404 });
    if (lead.agentId !== user.id) {
      return NextResponse.json({ error: "You can only access your own leads." }, { status: 403 });
    }

    await db.lead.delete({ where: { id } });

    await auditLog({
      source: "agent",
      action: "lead.delete",
      message: `Agent ${user.email} deleted lead "${lead.name}"`,
      meta: { leadId: id, agentId: user.id },
    });

    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("DELETE /api/agent/leads/[id] failed:", err);
    return NextResponse.json({ error: "Failed to delete the lead." }, { status: 500 });
  }
}
