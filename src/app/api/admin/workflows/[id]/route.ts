import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/core/db";
import { auditLog } from "@/lib/core/audit";
import { requireAdminFresh } from "@/lib/auth/server/session";
import { updateWorkflow } from "@/lib/services/workflows";
import { serviceErrorBody } from "@/lib/services/service-utils";

export const dynamic = "force-dynamic";

type RouteContext = { params: Promise<{ id: string }> };

// PATCH /api/admin/workflows/[id] — rules in updateWorkflow (src/lib/services/workflows.ts)
export async function PATCH(req: NextRequest, ctx: RouteContext) {
  const { user, error } = await requireAdminFresh();
  if (error) return error;
  try {
    const { id } = await ctx.params;
    const body = (await req.json()) as Record<string, unknown>;
    const { item } = await updateWorkflow(id, body, { id: user.id, name: user.name });
    return NextResponse.json({ item });
  } catch (e) {
    const refused = serviceErrorBody(e);
    if (refused) return NextResponse.json(refused.body, { status: refused.status });
    console.error("PATCH /api/admin/workflows/[id]", e);
    return NextResponse.json({ error: "Failed to update workflow" }, { status: 500 });
  }
}

// DELETE /api/admin/workflows/[id] — cascades run history
export async function DELETE(_req: NextRequest, ctx: RouteContext) {
  const { user, error } = await requireAdminFresh();
  if (error) return error;
  try {
    const { id } = await ctx.params;
    const existing = await db.workflow.findUnique({ where: { id } });
    if (!existing) return NextResponse.json({ error: "Workflow not found" }, { status: 404 });

    await db.workflow.delete({ where: { id } }); // WorkflowRun rows cascade via schema

    await auditLog({ source: "admin", action: "workflow_delete", message: `Workflow deleted: ${existing.name}`, meta: { id, by: user.name } });

    return NextResponse.json({ ok: true });
  } catch (e) {
    console.error("DELETE /api/admin/workflows/[id]", e);
    return NextResponse.json({ error: "Failed to delete workflow" }, { status: 500 });
  }
}
