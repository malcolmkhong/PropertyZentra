import { NextRequest, NextResponse } from "next/server";
import { requireActiveUser } from "@/lib/auth/server/session";
import { actionActorOf, actionStatuses, applyActionDecision, parseActionDecision } from "@/lib/ai/assistants/actions";

export const dynamic = "force-dynamic";

type RouteContext = { params: Promise<{ id: string }> };

// GET /api/ai/chat/actions/[id] — live status of one card (owner; admins any)
export async function GET(_req: NextRequest, ctx: RouteContext) {
  const { user, error } = await requireActiveUser();
  if (error) return error;
  try {
    const { id } = await ctx.params;
    const [action] = await actionStatuses([id], actionActorOf(user));
    if (!action) return NextResponse.json({ error: "This change was not found." }, { status: 404 });
    return NextResponse.json({ action });
  } catch (e) {
    console.error("GET /api/ai/chat/actions/[id]", e);
    return NextResponse.json({ error: "Failed to load the change" }, { status: 500 });
  }
}

// POST /api/ai/chat/actions/[id] — { decision: confirm|submit|cancel|withdraw|approve|deny, note? }
// Owner: confirm / submit / cancel / withdraw; admins: approve / deny (same rules and audit as the
// Approval Center). Idempotent: repeating a decision returns the current state; 409 on an illegal move.
export async function POST(req: NextRequest, ctx: RouteContext) {
  const { user, error } = await requireActiveUser();
  if (error) return error;
  try {
    const { id } = await ctx.params;
    const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
    const decision = parseActionDecision(body.decision);
    if (!decision) return NextResponse.json({ error: "decision must be confirm, submit, cancel, withdraw, approve or deny" }, { status: 400 });
    const note = typeof body.note === "string" ? body.note : undefined;
    const result = await applyActionDecision(id, decision, actionActorOf(user), note);
    if (!result.ok) return NextResponse.json({ error: result.error, ...(result.status ? { action: result.status } : {}) }, { status: result.httpStatus });
    return NextResponse.json({ action: result.status, changed: result.changed, message: result.message, ...(result.applying ? { applying: true } : {}) });
  } catch (e) {
    console.error("POST /api/ai/chat/actions/[id]", e);
    return NextResponse.json({ error: "Failed to apply the decision" }, { status: 500 });
  }
}
