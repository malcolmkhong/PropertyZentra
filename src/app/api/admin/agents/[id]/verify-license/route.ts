/**
 * [INPUT]: depends on requireAdminFresh, reverifyUserLicense, and LicenseVerificationError
 * [OUTPUT]: POST /api/admin/agents/[id]/verify-license — rechecks the saved LPEPH registration for an agent
 * [POS]: admin recheck boundary on the Agents screen; writes audit rows through the verification service
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */
import { NextRequest, NextResponse } from "next/server";
import { requireAdminFresh } from "@/lib/auth/server/session";
import { LicenseVerificationError, reverifyUserLicense } from "@/lib/services/license-verification";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

export async function POST(_req: NextRequest, ctx: Ctx) {
  const { user: admin, error } = await requireAdminFresh();
  if (error) return error;
  const { id } = await ctx.params;

  try {
    const result = await reverifyUserLicense(id, { id: admin.id, name: admin.name });
    return NextResponse.json({ ok: true, result });
  } catch (err) {
    if (err instanceof LicenseVerificationError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    console.error("POST /api/admin/agents/[id]/verify-license failed:", err);
    return NextResponse.json({ error: "Could not recheck the LPEPH registration." }, { status: 500 });
  }
}
