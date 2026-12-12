import { NextRequest, NextResponse } from "next/server";
import { requireAdminFresh } from "@/lib/auth/server/session";
import { updateCopilot } from "@/lib/services/copilots";
import { serviceErrorBody } from "@/lib/services/service-utils";

export const dynamic = "force-dynamic";

type RouteContext = { params: Promise<{ id: string }> };

// PATCH /api/admin/copilots/[key] — instructions, model, costLimitUsd, params, status (IDLE | PAUSED);
// rules in updateCopilot (src/lib/services/copilots.ts)
export async function PATCH(req: NextRequest, ctx: RouteContext) {
  const { user, error } = await requireAdminFresh();
  if (error) return error;
  try {
    const { id: key } = await ctx.params;
    const body = (await req.json()) as Record<string, unknown>;
    const { item } = await updateCopilot(key, body, { id: user.id, name: user.name });
    return NextResponse.json({ item });
  } catch (e) {
    const refused = serviceErrorBody(e);
    if (refused) return NextResponse.json(refused.body, { status: refused.status });
    console.error("PATCH /api/admin/copilots/[id]", e);
    return NextResponse.json({ error: "Failed to update copilot" }, { status: 500 });
  }
}
