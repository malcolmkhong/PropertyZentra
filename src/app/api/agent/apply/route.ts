import { serviceErrorBody } from "@/lib/core/validation";
import { NextRequest, NextResponse } from "next/server";
import { requireActiveUser } from "@/lib/auth/server/session";
import { AgentApplicationError, applyAsAgent } from "@/lib/services/agents";

export const dynamic = "force-dynamic";

/**
 * POST /api/agent/apply — submit an agent application (USER accounts only).
 *
 * body: { agency, license, phone, bio? }
 * 201 -> { agentStatus: "PENDING" }
 *
 * The application enters the admin verification queue. Role becomes AGENT
 * only after an admin approves it — applying does NOT grant portal access.
 * Rules in src/lib/services/agents.ts (applyAsAgent).
 */
export async function POST(req: NextRequest) {
  const { user, error } = await requireActiveUser();
  if (error) return error;

  try {
    const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
    const result = await applyAsAgent(user.id, body ?? {});
    return NextResponse.json(result, { status: 201 });
  } catch (err) {
    const refused = serviceErrorBody(err);
    if (refused) return NextResponse.json(refused.body, { status: refused.status });
    console.error("POST /api/agent/apply failed:", err);
    return NextResponse.json({ error: "Failed to submit your application. Please try again." }, { status: 500 });
  }
}
