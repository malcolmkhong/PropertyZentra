import { serviceErrorBody } from "@/lib/core/validation";
import { NextRequest, NextResponse } from "next/server";
import { requireAdminFresh } from "@/lib/auth/server/session";
import { resolveApproval } from "@/lib/approvals/approvals";
import { ServiceError } from "@/lib/services/service-utils";

export const dynamic = "force-dynamic";

type RouteContext = { params: Promise<{ id: string }> };

// PATCH /api/admin/approvals/[id] — { action: "APPROVE" | "REJECT", notes? }
// Approves/rejects with REAL side effects on the referenced record. AI_ACTION approvals execute
// the stored tool call and push the result into the requester's chat + notifications (see
// src/lib/ai/action-runner.ts) — the same path as Approve / Deny on a Console Assistant card.
// 409 when the request was already decided (or is being decided) elsewhere, or not yet submitted.
export async function PATCH(req: NextRequest, ctx: RouteContext) {
  const { user, error } = await requireAdminFresh();
  if (error) return error;
  try {
    const { id } = await ctx.params;
    const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
    const action = String(body.action ?? "").toUpperCase();
    if (action !== "APPROVE" && action !== "REJECT") {
      return NextResponse.json({ error: "action must be APPROVE or REJECT" }, { status: 400 });
    }

    const updated = await resolveApproval({
      approvalId: id,
      action,
      notes: typeof body.notes === "string" ? body.notes : undefined,
      resolver: user.name || "admin",
      resolverId: user.id,
    });

    return NextResponse.json({ item: updated });
  } catch (e) {
    const refused = serviceErrorBody(e);
    if (refused) return NextResponse.json(refused.body, { status: refused.status });
    console.error("PATCH /api/admin/approvals/[id]", e);
    return NextResponse.json({ error: "Failed to resolve approval" }, { status: 500 });
  }
}
