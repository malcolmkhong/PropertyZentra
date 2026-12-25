import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth/server/session";
import { currentAiIncident } from "@/lib/ai/ai-incident";
import { collectSystemStatus } from "@/lib/core/pipeline-status";

export const dynamic = "force-dynamic";

// GET /api/admin/ai-incident — the open AI incident for the red admin banner (SMALL-GAPS G14):
// { incident: null | { id, cause, startedAt (ISO), affectedUsers, lastError? } }. Admins only.
export async function GET() {
  const { error } = await requireAdmin();
  if (error) return error;
  const [incident, system] = await Promise.all([currentAiIncident(), collectSystemStatus().catch(() => null)]);
  const problems = (system?.components ?? [])
    .filter((item) => item.status === "failing" || item.status === "misconfigured")
    .slice(0, 6)
    .map((item) => ({ id: item.id, area: item.area, label: item.label, status: item.status, message: item.message, link: item.link ?? "/admin/ai" }));
  return NextResponse.json({ incident, problems, overall: system?.overall ?? "unknown" });
}
