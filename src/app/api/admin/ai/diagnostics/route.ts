/**
 * [INPUT]: depends on admin session and AI configuration diagnostic service
 * [OUTPUT]: exports dynamic GET /api/admin/ai/diagnostics returning the AI configuration diagnostic fields plus system status report
 * [POS]: admin diagnostics API boundary for gateway/provider/credential/model/URL readiness and whole-project stage status
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */
import { NextResponse } from "next/server";
import { requireAdminFresh } from "@/lib/auth/server/session";
import { getAiConfigurationDiagnostic } from "@/lib/ai/diagnostics";
import { collectSystemStatus } from "@/lib/core/pipeline-status";

export const dynamic = "force-dynamic";

export async function GET() {
  const { error } = await requireAdminFresh();
  if (error) return error;
  try {
    const [diagnostic, system] = await Promise.all([getAiConfigurationDiagnostic(), collectSystemStatus()]);
    return NextResponse.json({ ...diagnostic, system });
  } catch (e) {
    console.error("GET /api/admin/ai/diagnostics", e);
    return NextResponse.json({ error: "Failed to diagnose AI configuration" }, { status: 500 });
  }
}
