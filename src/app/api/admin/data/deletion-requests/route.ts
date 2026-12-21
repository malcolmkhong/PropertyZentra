/**
 * [INPUT]: depends on requireAdminFresh and data-rights deletion request/fulfilment services
 * [OUTPUT]: GET pending/fulfilled deletion requests; POST fulfils one reviewed request
 * [POS]: admin-only PDPA deletion queue API; every fulfilment requires a support reason and records an AUDIT outcome
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */
import { NextRequest, NextResponse } from "next/server";
import { requireAdminFresh } from "@/lib/auth/server/session";
import { fulfilAccountDeletion, listDeletionRequests } from "@/features/data-rights";

export const dynamic = "force-dynamic";

function text(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

export async function GET() {
  const { error } = await requireAdminFresh();
  if (error) return error;
  try {
    const requests = await listDeletionRequests();
    return NextResponse.json({ requests });
  } catch {
    return NextResponse.json({ error: "Could not load deletion requests" }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  const { user, error } = await requireAdminFresh();
  if (error) return error;
  const body = await req.json().catch(() => ({}));
  try {
    const result = await fulfilAccountDeletion({
      requestId: text((body as Record<string, unknown>).requestId),
      reason: text((body as Record<string, unknown>).reason),
      adminId: user.id,
      adminName: user.name ?? null,
    });
    return NextResponse.json(result, { status: result.ok ? 200 : 400 });
  } catch {
    console.error("POST /api/admin/data/deletion-requests failed");
    return NextResponse.json({ ok: false, error: "Could not fulfil the deletion request" }, { status: 500 });
  }
}
