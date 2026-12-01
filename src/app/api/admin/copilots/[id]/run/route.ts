import { NextResponse } from "next/server";
import { requireAdminFresh } from "@/lib/session";
import { db } from "@/lib/db";
import { runAgent, type RunLog } from "@/lib/automation/engine";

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
    await db.systemLog.create({
      data: {
        level: "AUDIT",
        source: "admin",
        action: "agent_run",
        message: `Agent "${key}" triggered manually by ${user.name} — ${items} item(s) produced`,
      },
    });
    return NextResponse.json({ ok: true, items, logs });
  } catch (e) {
    return NextResponse.json(
      { error: e instanceof Error ? e.message : "Agent execution failed" },
      { status: 400 }
    );
  }
}
