import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/core/db";
import { requireActiveUser } from "@/lib/auth/server/session";
import { assistantRequestOf, resolveChatAssistant } from "@/lib/ai/chat-assistant";
import { ensureChatSummary, loadChatSummary } from "@/features/chat-summary";

export const dynamic = "force-dynamic";

type RouteContext = { params: Promise<{ id: string }> };

/**
 * [INPUT]: depends on the active-user guard, chat assistant resolution, and the chat-summary service
 * [OUTPUT]: GET / POST handlers returning one ChatSummary payload for an owned chat session
 * [POS]: ownership-guarded summary endpoint under the chat session API; never calls an AI provider
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */

/**
 * One chat of this user. `?assistant=` names the assistant the caller works with: when it is
 * given, the chat must belong to that assistant too (history never crosses assistants).
 */
async function ownSession(req: NextRequest, id: string) {
  const { user, error } = await requireActiveUser();
  if (error) return { error };
  const session = await db.chatSession.findUnique({ where: { id }, select: { id: true, userId: true, assistant: true } });
  if (!session || session.userId !== user.id) {
    return { error: NextResponse.json({ error: "Chat session not found" }, { status: 404 }) };
  }
  const requested = req.nextUrl.searchParams.get("assistant");
  if (requested) {
    const resolved = await resolveChatAssistant(user, assistantRequestOf(req.nextUrl.searchParams), { requireEnabled: false });
    if (!resolved.ok) return { error: NextResponse.json(resolved.body, { status: resolved.status }) };
    if (session.assistant !== resolved.key) {
      return { error: NextResponse.json({ error: "Chat session not found" }, { status: 404 }) };
    }
  }
  return { session };
}

// GET /api/ai/chat/sessions/[id]/summary — the saved rolling digest; never writes
export async function GET(req: NextRequest, ctx: RouteContext) {
  try {
    const { id } = await ctx.params;
    const { error } = await ownSession(req, id);
    if (error) return error;
    return NextResponse.json(await loadChatSummary(id));
  } catch (e) {
    console.error("GET /api/ai/chat/sessions/[id]/summary", e);
    return NextResponse.json({ error: "Failed to load chat summary" }, { status: 500 });
  }
}

// POST /api/ai/chat/sessions/[id]/summary — refresh the local digest from recent messages
export async function POST(req: NextRequest, ctx: RouteContext) {
  try {
    const { id } = await ctx.params;
    const { error } = await ownSession(req, id);
    if (error) return error;
    const summary = await ensureChatSummary(id);
    if (!summary) return NextResponse.json({ error: "No messages to summarize" }, { status: 409 });
    return NextResponse.json(summary);
  } catch (e) {
    console.error("POST /api/ai/chat/sessions/[id]/summary", e);
    return NextResponse.json({ error: "Failed to build chat summary" }, { status: 500 });
  }
}
