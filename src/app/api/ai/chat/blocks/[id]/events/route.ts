import { NextResponse } from "next/server";
import { requireActiveUser } from "@/lib/auth/server/session";
import { handleBlockEvent } from "@/lib/genui/interactions";

export const dynamic = "force-dynamic";

type RouteContext = { params: Promise<{ id: string }> };

// POST /api/ai/chat/blocks/[id]/events — { action, payload?, baseRev } → 200 { block, created?, action? } | { error, code, block? }
// (400 invalid_action / invalid_payload, 403 forbidden, 404 not_found, 409 conflict, 422 tool_error, 429 rate_limited).
// state: saved state patch · rerun: read tool again through the gate (free, 20/min) · propose: write tool → confirmation card.
// See src/lib/genui/interactions.ts and docs/AI-GENUI.md.
export async function POST(req: Request, ctx: RouteContext) {
  const { user, error } = await requireActiveUser();
  if (error) return error;
  try {
    const { id } = await ctx.params;
    const body: unknown = await req.json().catch(() => null);
    const outcome = await handleBlockEvent(user, id, body);
    return NextResponse.json(outcome.body, { status: outcome.status });
  } catch (e) {
    console.error("POST /api/ai/chat/blocks/[id]/events", e);
    return NextResponse.json({ error: "Something went wrong. Please try again." }, { status: 500 });
  }
}
