import { NextResponse } from "next/server";
import { requireAdminFresh } from "@/lib/auth/server/session";
import { db } from "@/lib/core/db";
import { auditLog } from "@/lib/core/audit";
import { runAgent, type RunLog } from "@/lib/automation/copilots";
import { errorMessage } from "@/lib/core/api-client";

export const maxDuration = 300;

export async function POST(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { user, error } = await requireAdminFresh();
  if (error) return error;
  const { id: key } = await params;
  try {
    const logs: RunLog[] = [];
    // Merge the agent's saved run parameters (Configure dialog) into the call.
    const agent = await db.aiAgent.findUnique({ where: { key }, select: { params: true } });
    let runParams: Record<string, unknown> = {};
    if (agent?.params) {
      try {
        runParams = JSON.parse(agent.params) as Record<string, unknown>;
      } catch { /* malformed saved params are ignored — engine defaults apply */ }
    }
    const items = await runAgent(key, runParams, logs);
    await auditLog({ source: "admin", action: "agent_run", message: `Agent "${key}" triggered manually by ${user.name} — ${items} item(s) produced` });
    return NextResponse.json({ ok: true, items, logs });
  } catch (e) {
    return NextResponse.json(
      { error: errorMessage(e, "Agent execution failed") },
      { status: 400 }
    );
  }
}
