import { serviceErrorBody } from "@/lib/core/validation";
import { NextRequest, NextResponse } from "next/server";
import { requireActiveUser } from "@/lib/auth/server/session";
import { actionActorOf, actionStatuses, applyActionDecisions, listSessionActions, parseActionDecision } from "@/lib/ai/assistants/actions";
import { ServiceError } from "@/lib/services/service-utils";

export const dynamic = "force-dynamic";

// GET /api/ai/chat/actions?ids=a,b — live status of the caller's cards (admins: any AI action)
// GET /api/ai/chat/actions?sessionId= — every card of one of the caller's chats ({proposal, status})
export async function GET(req: NextRequest) {
  const { user, error } = await requireActiveUser();
  if (error) return error;
  try {
    const actor = actionActorOf(user);
    const sessionId = req.nextUrl.searchParams.get("sessionId");
    if (sessionId) {
      const cards = await listSessionActions(sessionId, actor);
      if (!cards) return NextResponse.json({ error: "Chat session not found" }, { status: 404 });
      return NextResponse.json({ actions: cards });
    }
    const ids = (req.nextUrl.searchParams.get("ids") ?? "").split(",").map((id) => id.trim()).filter(Boolean);
    if (ids.length === 0) return NextResponse.json({ error: "Pass ids=… or sessionId=…" }, { status: 400 });
    return NextResponse.json({ actions: await actionStatuses(ids, actor) });
  } catch (e) {
    console.error("GET /api/ai/chat/actions", e);
    return NextResponse.json({ error: "Failed to load the changes" }, { status: 500 });
  }
}

// POST /api/ai/chat/actions — { ids: string[], decision, note? }: the same decision on several cards ("Submit all")
export async function POST(req: NextRequest) {
  const { user, error } = await requireActiveUser();
  if (error) return error;
  try {
    const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
    const decision = parseActionDecision(body.decision);
    const ids = Array.isArray(body.ids) ? body.ids.filter((id): id is string => typeof id === "string") : [];
    if (!decision || ids.length === 0) return NextResponse.json({ error: "Send { ids: [...], decision }" }, { status: 400 });
    const note = typeof body.note === "string" ? body.note : undefined;
    const results = await applyActionDecisions(ids, decision, actionActorOf(user), note);
    // actions: the state of every card that still exists (also after a refused move); results: per card
    return NextResponse.json({
      actions: results.flatMap(({ result }) => (result.status ? [result.status] : [])),
      results: results.map(({ id, result }) => (result.ok
        ? { id, ok: true, changed: result.changed, message: result.message, ...(result.applying ? { applying: true } : {}) }
        : { id, ok: false, error: result.error, httpStatus: result.httpStatus })),
    });
  } catch (e) {
    const refused = serviceErrorBody(e);
    if (refused) return NextResponse.json(refused.body, { status: refused.status });
    console.error("POST /api/ai/chat/actions", e);
    return NextResponse.json({ error: "Failed to apply the decision" }, { status: 500 });
  }
}
