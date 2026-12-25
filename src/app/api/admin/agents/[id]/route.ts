import { serviceErrorBody } from "@/lib/core/validation";
import { NextRequest, NextResponse } from "next/server";
import { requireAdminFresh } from "@/lib/auth/server/session";
import { AgentLifecycleError, decideAgent, isAgentAction } from "@/lib/services/agents";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

/**
 * PATCH /api/admin/agents/[id] — agent lifecycle decisions (rules in src/lib/services/agents.ts).
 *
 * body: { action: "approve" | "reject" | "suspend" | "reinstate", note? }
 *
 * Effects:
 *  approve   -> role=AGENT, agentStatus=APPROVED (grants portal access; from PENDING or REJECTED)
 *  reject    -> role becomes USER, agentStatus=REJECTED (+ note to user)
 *  suspend   -> agentStatus=SUSPENDED, all listings -> INACTIVE (portal access revoked immediately)
 *  reinstate -> agentStatus=APPROVED (listings stay INACTIVE; agent reactivates them)
 */
export async function PATCH(req: NextRequest, ctx: Ctx) {
  const { user: admin, error } = await requireAdminFresh();
  if (error) return error;
  const { id } = await ctx.params;

  try {
    const body = (await req.json().catch(() => null)) as { action?: string; note?: string } | null;
    const action = body?.action || "";
    const note = (body?.note || "").trim().slice(0, 1000) || null;
    if (!isAgentAction(action)) return NextResponse.json({ error: "Unknown action." }, { status: 400 });

    const result = await decideAgent(id, action, { id: admin.id, name: admin.name }, note);
    return NextResponse.json({ ok: true, agentStatus: result.agentStatus });
  } catch (err) {
    const refused = serviceErrorBody(err);
    if (refused) return NextResponse.json(refused.body, { status: refused.status });
    console.error("PATCH /api/admin/agents/[id] failed:", err);
    return NextResponse.json({ error: "Failed to update the agent." }, { status: 500 });
  }
}