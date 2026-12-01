import { NextRequest, NextResponse } from "next/server";
import { requireAdminFresh } from "@/lib/session";
import { resolveApproval } from "@/lib/approvals";

export const dynamic = "force-dynamic";

type RouteContext = { params: Promise<{ id: string }> };

// PATCH /api/admin/approvals/[id] — { action: "APPROVE" | "REJECT", notes? }
// Approves/rejects with REAL side effects on the referenced record.
// AI_ACTION approvals execute the stored tool call and push the result into
// the requester's chat + notifications (see src/lib/ai/action-runner.ts).
export async function PATCH(req: NextRequest, ctx: RouteContext) {
  const { user, error } = await requireAdminFresh();
  if (error) return error;
  try {
    const { id } = await ctx.params;
    const body = (await req.json()) as Record<string, unknown>;
    const action = String(body.action ?? "").toUpperCase();
    if (action !== "APPROVE" && action !== "REJECT") {
      return NextResponse.json({ error: "action must be APPROVE or REJECT" }, { status: 400 });
    }

    const updated = await resolveApproval({
      approvalId: id,
      action: action as "APPROVE" | "REJECT",
      notes: typeof body.notes === "string" ? body.notes : undefined,
      resolver: user.name || "admin",
    });

    return NextResponse.json({ item: updated });
  } catch (e) {
    const message = e instanceof Error ? e.message : "Failed to resolve approval";
    const conflict = message.toLowerCase().includes("already resolved") || message.toLowerCase().includes("not found");
    console.error("PATCH /api/admin/approvals/[id]", e);
    return NextResponse.json({ error: message }, { status: conflict ? (message.toLowerCase().includes("not found") ? 404 : 409) : 500 });
  }
}
