import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/core/db";
import { requireActiveUser } from "@/lib/auth/server/session";
import { maskSecrets } from "@/lib/ai/tools/executors";
import { assistantRequestOf, resolveChatAssistant, type ChatAccount } from "@/lib/ai/chat-assistant";
import { actionActorOf, sessionActionStatuses } from "@/lib/ai/assistants/actions";
import { listSessionBlocks } from "@/lib/genui/store";
import { BLOCKS_SINCE_PARAM, type SessionBlocksPayload } from "@/lib/genui/types";

export const dynamic = "force-dynamic";

type RouteContext = { params: Promise<{ id: string }> };

/** The chat, when it belongs to this user AND the request's assistant (another assistant's chat is "not found"). */
async function ownSession(req: NextRequest, user: ChatAccount, id: string) {
  const resolved = await resolveChatAssistant(user, assistantRequestOf(req.nextUrl.searchParams), { requireEnabled: false });
  if (!resolved.ok) return { error: NextResponse.json(resolved.body, { status: resolved.status }) };
  const session = await db.chatSession.findUnique({ where: { id } });
  if (!session || session.userId !== user.id || session.assistant !== resolved.key) return { error: NextResponse.json({ error: "Chat session not found" }, { status: 404 }) };
  return { session };
}

/** `?blocksSince=<iso>` as a date; absent or invalid → every block. */
function blocksSince(req: NextRequest): Date | undefined {
  const raw = req.nextUrl.searchParams.get(BLOCKS_SINCE_PARAM);
  const since = raw ? new Date(raw) : undefined;
  return since && !Number.isNaN(since.getTime()) ? since : undefined;
}

// GET /api/ai/chat/sessions/[id]?assistant=&blocksSince= — one chat of this assistant: messages, usage totals, the live state
// of its cards and its GenUI blocks (`blocks`; with blocksSince only those changed since; `blocksAt` = the next blocksSince)
export async function GET(req: NextRequest, ctx: RouteContext) {
  const { user, error } = await requireActiveUser();
  if (error) return error;
  try {
    const { id } = await ctx.params;
    const { session, error: notFound } = await ownSession(req, user, id);
    if (!session) return notFound;
    // taken before the reads: a block changed while they run is picked up by the next poll
    const blocksAt = new Date().toISOString();
    const messages = await db.chatMessage.findMany({
      where: { sessionId: id },
      orderBy: { createdAt: "asc" },
      take: 200,
      select: { id: true, role: true, content: true, meta: true, createdAt: true },
    });
    const out = messages.map((m) => ({ ...m, createdAt: m.createdAt.toISOString(), meta: m.meta ? (JSON.parse(m.meta) as Record<string, unknown>) : null }));
    // Secrets from approved AI actions (e.g. a new API key) are shown on this first
    // read only, then masked in storage.
    for (const m of out) {
      const reveal = m.meta?.revealOnce;
      if (!m.meta || !Array.isArray(reveal)) continue;
      const secrets = reveal.filter((s): s is string => typeof s === "string");
      const { revealOnce: _drop, ...rest } = m.meta;
      void _drop;
      m.meta = rest;
      await db.chatMessage.update({
        where: { id: m.id },
        data: { content: maskSecrets(m.content, secrets), meta: JSON.stringify(maskSecrets(rest, secrets)) },
      });
    }
    return NextResponse.json({
      session: { id: session.id, title: session.title, language: session.language, assistant: session.assistant, model: session.model },
      messages: out,
      usage: { promptTokens: session.promptTokens, completionTokens: session.completionTokens, creditsSen: session.creditsSen, costUsd: session.costUsd },
      actions: await sessionActionStatuses(id, actionActorOf(user)),
      blocks: await listSessionBlocks(id, blocksSince(req)),
      blocksAt,
    } satisfies Record<string, unknown> & SessionBlocksPayload);
  } catch (e) {
    console.error("GET /api/ai/chat/sessions/[id]", e);
    return NextResponse.json({ error: "Failed to load chat" }, { status: 500 });
  }
}

// DELETE /api/ai/chat/sessions/[id]?assistant=
export async function DELETE(req: NextRequest, ctx: RouteContext) {
  const { user, error } = await requireActiveUser();
  if (error) return error;
  try {
    const { id } = await ctx.params;
    const { session, error: notFound } = await ownSession(req, user, id);
    if (!session) return notFound;
    await db.chatSession.delete({ where: { id } });
    return NextResponse.json({ ok: true });
  } catch (e) {
    console.error("DELETE /api/ai/chat/sessions/[id]", e);
    return NextResponse.json({ error: "Failed to delete session" }, { status: 500 });
  }
}
