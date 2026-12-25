/**
 * [INPUT]: depends on requireActiveUser, verifyUserLicense, and LicenseVerificationError
 * [OUTPUT]: POST /api/agent/license-verification — runs LPEPH BIS verification and returns the saved profile snapshot
 * [POS]: self-service verification boundary used by the application and agent profile screens
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */
import { serviceErrorBody } from "@/lib/core/validation";
import { NextRequest, NextResponse } from "next/server";
import { requireActiveUser } from "@/lib/auth/server/session";
import { LicenseVerificationError, verifyUserLicense } from "@/lib/services/license-verification";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  const { user, error } = await requireActiveUser();
  if (error) return error;

  try {
    const body = (await req.json().catch(() => null)) as { category?: unknown; registrationNumber?: unknown } | null;
    if (!body) return NextResponse.json({ error: "Invalid request body." }, { status: 400 });
    const result = await verifyUserLicense({
      userId: user.id,
      category: body.category,
      registrationNumber: body.registrationNumber,
    });
    return NextResponse.json({ result });
  } catch (err) {
    const refused = serviceErrorBody(err);
    if (refused) return NextResponse.json(refused.body, { status: refused.status });
    console.error("POST /api/agent/license-verification failed:", err);
    return NextResponse.json({ error: "Could not verify the registration. Please try again." }, { status: 500 });
  }
}
