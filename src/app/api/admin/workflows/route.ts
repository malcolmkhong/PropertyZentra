import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/core/db";
import { requireAdminFresh } from "@/lib/auth/server/session";
import { WORKFLOW_INCLUDE, createWorkflow } from "@/lib/services/workflows";
import { serviceErrorBody } from "@/lib/services/service-utils";

export const dynamic = "force-dynamic";

// GET /api/admin/workflows — workflows incl. latest 5 runs each and their total run count
export async function GET(req: NextRequest) {
  const { error } = await requireAdminFresh();
  if (error) return error;
  try {
    const sp = req.nextUrl.searchParams;
    const pageSize = Math.min(100, Math.max(1, Number(sp.get("pageSize")) || 100));
    const items = await db.workflow.findMany({
      orderBy: { createdAt: "asc" },
      take: pageSize,
      include: WORKFLOW_INCLUDE,
    });
    return NextResponse.json({ items, total: items.length, page: 1, pageSize });
  } catch (e) {
    console.error("GET /api/admin/workflows", e);
    return NextResponse.json({ error: "Failed to load workflows" }, { status: 500 });
  }
}

// POST /api/admin/workflows — rules in createWorkflow (src/lib/services/workflows.ts)
export async function POST(req: NextRequest) {
  const { user, error } = await requireAdminFresh();
  if (error) return error;
  try {
    const body = (await req.json()) as Record<string, unknown>;
    const workflow = await createWorkflow(body, { id: user.id, name: user.name });
    return NextResponse.json({ item: workflow }, { status: 201 });
  } catch (e) {
    const refused = serviceErrorBody(e);
    if (refused) return NextResponse.json(refused.body, { status: refused.status });
    console.error("POST /api/admin/workflows", e);
    return NextResponse.json({ error: "Failed to create workflow" }, { status: 500 });
  }
}
