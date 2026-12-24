/**
 * [INPUT]: depends on admin session and AI configuration diagnostic service
 * [OUTPUT]: exports dynamic GET /api/admin/ai/diagnostics returning safe configuration issues
 * [POS]: admin diagnostics API boundary for gateway/provider/credential/model/URL readiness
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */
import { NextResponse } from "next/server";
import { requireAdminFresh } from "@/lib/auth/server/session";
import { getAiConfigurationDiagnostic } from "@/lib/ai/diagnostics";

export const dynamic = "force-dynamic";

export async function GET() {
  const { error } = await requireAdminFresh();
  if (error) return error;
  try {
    return NextResponse.json(await getAiConfigurationDiagnostic());
  } catch (e) {
    console.error("GET /api/admin/ai/diagnostics", e);
    return NextResponse.json({ error: "Failed to diagnose AI configuration" }, { status: 500 });
  }
}
