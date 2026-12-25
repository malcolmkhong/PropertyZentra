/**
 * [INPUT]: requireActiveUser guard, AI_MEMORY consent, owned ChatSession lookup, server-derived chat memory scopes and AiMemory draft rows
 * [OUTPUT]: GET /api/account/memory/activity?sessionId= returns pending draft ids/keys/count; DELETE dismisses those pending drafts with tombstones
 * [POS]: activity boundary for the dock's memory suggestion notice and Undo action; never returns fact values or rows outside the session's write scope
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */
import { NextRequest, NextResponse } from "next/server";
import { requireActiveUser } from "@/lib/auth/server/session";
import { db } from "@/lib/core/db";
import { hasActiveConsent } from "@/features/consent";
import { resolveChatMemoryScopes } from "@/lib/ai/chat-memory-context";
import { isAssistantKey } from "@/lib/ai/assistants/types";
import { forgetMemory, resolveMemoryCaller } from "@/features/memory";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const { user, error } = await requireActiveUser();
  if (error) return error;
  const sessionId = req.nextUrl.searchParams.get("sessionId")?.trim() ?? "";
  if (!sessionId) return NextResponse.json({ error: "sessionId is required." }, { status: 400 });
  try {
    const session = await db.chatSession.findFirst({
      where: { id: sessionId, userId: user.id },
      select: { id: true, assistant: true },
    });
    if (!session) return NextResponse.json({ error: "Chat session not found." }, { status: 404 });
    if (!isAssistantKey(session.assistant)) return NextResponse.json({ drafts: [], count: 0 });
    if (!(await hasActiveConsent(user.id, "AI_MEMORY"))) return NextResponse.json({ drafts: [], count: 0 });
    const caller = await resolveMemoryCaller(user);
    const scopes = resolveChatMemoryScopes({ assistant: session.assistant, account: caller, sessionId: session.id });
    if (!scopes) return NextResponse.json({ drafts: [], count: 0 });
    const scopeType = scopes.write.scopeType;
    const scopeId = scopes.write.scopeId ?? "";
    const rows = db.aiMemory
      ? await db.aiMemory.findMany({
          where: {
            scopeType,
            scopeId,
            assistant: scopes.write.assistant,
            namespace: scopes.write.namespace,
            status: "draft",
            sourceChatId: session.id,
            OR: [{ expiresAt: null }, { expiresAt: { gt: new Date() } }],
          },
          orderBy: { updatedAt: "desc" },
          take: 10,
          select: { id: true, key: true },
        })
      : [];
    return NextResponse.json({ drafts: rows, count: rows.length });
  } catch {
    return NextResponse.json({ error: "Could not load memory activity." }, { status: 500 });
  }
}

export async function DELETE(req: NextRequest) {
  const { user, error } = await requireActiveUser();
  if (error) return error;
  try {
    const body = (await req.json().catch(() => ({}))) as { sessionId?: unknown };
    const sessionId = (typeof body.sessionId === "string" ? body.sessionId : req.nextUrl.searchParams.get("sessionId") ?? "").trim();
    if (!sessionId) return NextResponse.json({ error: "sessionId is required." }, { status: 400 });
    const session = await db.chatSession.findFirst({
      where: { id: sessionId, userId: user.id },
      select: { id: true, assistant: true },
    });
    if (!session) return NextResponse.json({ error: "Chat session not found." }, { status: 404 });
    if (!isAssistantKey(session.assistant)) return NextResponse.json({ ok: true, discarded: 0 });
    const caller = await resolveMemoryCaller(user);
    const scopes = resolveChatMemoryScopes({ assistant: session.assistant, account: caller, sessionId: session.id });
    if (!scopes) return NextResponse.json({ ok: true, discarded: 0 });
    const write = scopes.write;
    const drafts = db.aiMemory
      ? await db.aiMemory.findMany({
          where: {
            scopeType: write.scopeType,
            scopeId: write.scopeId ?? "",
            assistant: write.assistant,
            namespace: write.namespace,
            status: "draft",
            sourceChatId: session.id,
          },
          select: { key: true },
        })
      : [];
    for (const draft of drafts) await forgetMemory(write, draft.key, user.id, "Dismissed from chat memory notice");
    return NextResponse.json({ ok: true, discarded: drafts.length });
  } catch {
    return NextResponse.json({ error: "Could not dismiss memory suggestions." }, { status: 500 });
  }
}
