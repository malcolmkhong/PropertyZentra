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
    const items = await runAgent(key, {}, logs);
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
