/**
 * [INPUT]: depends on requireAdminFresh, backfillApprovedAgents, and ServiceError handling
 * [OUTPUT]: POST /api/admin/agents/backfill-license-verification — auto-verifies existing approved agents with saved license numbers
 * [POS]: one-time admin backfill boundary for pre-verification approved agents; writes audit through the verification service
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */
import { serviceErrorBody } from "@/lib/core/validation";
import { NextRequest, NextResponse } from "next/server";
import { requireAdminFresh } from "@/lib/auth/server/session";
import { LicenseVerificationError } from "@/lib/services/license-verification";
import { backfillApprovedAgents } from "@/lib/services/license-verification-backfill";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  const { user: admin, error } = await requireAdminFresh();
  if (error) return error;

  try {
    const body = (await req.json().catch(() => null)) as { limit?: unknown; userIds?: unknown } | null;
    const limit = typeof body?.limit === "number" && Number.isFinite(body.limit) ? Math.floor(body.limit) : undefined;
    const userIds = Array.isArray(body?.userIds) ? body.userIds.filter((id): id is string => typeof id === "string" && id.trim().length > 0) : undefined;
    const summary = await backfillApprovedAgents({ id: admin.id, name: admin.name }, { limit, userIds });
    return NextResponse.json({ ok: true, summary });
  } catch (err) {
    const refused = serviceErrorBody(err);
    if (refused) return NextResponse.json(refused.body, { status: refused.status });
    console.error("POST /api/admin/agents/backfill-license-verification failed:", err);
    return NextResponse.json({ error: "Could not backfill LPEPH verification." }, { status: 500 });
  }
}
