/**
 * [INPUT]: requireActiveUser guard and requestAccountDeletion service from @/features/data-rights
 * [OUTPUT]: POST /api/account/delete — protected, request-only deletion workflow
 * [POS]: write boundary of member PDPA self-service; never issues a database delete
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */
import { NextRequest, NextResponse } from "next/server";
import { requireActiveUser } from "@/lib/auth/server/session";
import { requestAccountDeletion } from "@/features/data-rights";

export const dynamic = "force-dynamic";

const CONFIRMATION = "DELETE MY DATA";

export async function POST(req: NextRequest) {
  const { user, error } = await requireActiveUser();
  if (error) return error;

  const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  if (typeof body.confirmation !== "string" || body.confirmation.trim() !== CONFIRMATION) {
    return NextResponse.json({ error: `Type ${CONFIRMATION} to request deletion.` }, { status: 400 });
  }

  try {
    const request = await requestAccountDeletion(user, CONFIRMATION);
    if (!request) return NextResponse.json({ error: "Account not found." }, { status: 404 });
    return NextResponse.json(request, { status: 202 });
  } catch {
    return NextResponse.json({ error: "Could not record your deletion request." }, { status: 500 });
  }
}
