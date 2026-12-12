import { NextResponse } from "next/server";
import { requireAdminFresh } from "@/lib/auth/server/session";
import { runWorkflow } from "@/lib/automation/engine";
import { errorMessage } from "@/lib/core/api-client";

export const maxDuration = 300;

export async function POST(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { user, error } = await requireAdminFresh();
  if (error) return error;
  const { id } = await params;
  try {
    const run = await runWorkflow(id, "MANUAL");
    return NextResponse.json({ ok: true, run, startedBy: user.name });
  } catch (e) {
    return NextResponse.json(
      { error: errorMessage(e, "Workflow execution failed") },
      { status: 400 }
    );
  }
}
