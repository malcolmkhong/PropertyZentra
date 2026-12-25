/**
 * [INPUT]: requireActiveUser guard, owned ChatSession lookup, AI_MEMORY consent, resolveMemoryCaller, chat memory scopes, listActiveMemory/forgetSessionMemory and agency write permission
 * [OUTPUT]: GET /api/account/memory/session?sessionId= returns active facts visible to that chat's assistant plus forget count; DELETE tombstones facts learned from that chat
 * [POS]: session-scoped memory read and chat-forget boundary for the dock context panel; ownership and scope resolution stay server-side
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */
import { NextRequest, NextResponse } from "next/server";
import { requireActiveUser } from "@/lib/auth/server/session";
import { db } from "@/lib/core/db";
import { hasActiveConsent } from "@/features/consent";
import { isAssistantKey } from "@/lib/ai/assistants/types";
import { resolveChatMemoryScopes } from "@/lib/ai/chat-memory-context";
import {
  canWriteAgencyMemory,
  forgetSessionMemory,
  listActiveMemory,
  resolveMemoryCaller,
} from "@/features/memory";
import { normalizeScope } from "@/features/memory/permissions";

export const dynamic = "force-dynamic";

async function ownedSession(userId: string, sessionId: string) {
  if (!sessionId) return null;
  return db.chatSession.findFirst({
    where: { id: sessionId, userId },
    select: { id: true, assistant: true },
  });
}

export async function GET(req: NextRequest) {
  const { user, error } = await requireActiveUser();
  if (error) return error;
  const sessionId = req.nextUrl.searchParams.get("sessionId")?.trim() ?? "";
  if (!sessionId) return NextResponse.json({ error: "sessionId is required." }, { status: 400 });
  try {
    const session = await ownedSession(user.id, sessionId);
    if (!session) return NextResponse.json({ error: "Chat session not found." }, { status: 404 });
    if (!isAssistantKey(session.assistant)) {
      return NextResponse.json({ enabled: false, facts: [], forgetChatCount: 0, canWriteAgency: false });
    }
    const caller = await resolveMemoryCaller(user);
    const canWriteAgency = canWriteAgencyMemory(caller);
    const enabled = await hasActiveConsent(user.id, "AI_MEMORY");
    if (!enabled) {
      return NextResponse.json({ enabled: false, facts: [], forgetChatCount: 0, canWriteAgency });
    }
    const scopes = resolveChatMemoryScopes({ assistant: session.assistant, account: caller, sessionId: session.id });
    if (!scopes) {
      return NextResponse.json({ enabled: true, facts: [], forgetChatCount: 0, canWriteAgency });
    }
    const write = normalizeScope(scopes.write);
    const [facts, forgetChatCount] = await Promise.all([
      listActiveMemory(scopes.read, caller),
      db.aiMemory
        ? db.aiMemory.count({
            where: {
              scopeType: write.scopeType,
              scopeId: write.scopeId,
              assistant: write.assistant,
              namespace: write.namespace,
              sourceChatId: session.id,
              status: { not: "deleted" },
            },
          })
        : Promise.resolve(0),
    ]);
    return NextResponse.json({
      enabled: true,
      facts: facts.map((fact) => ({
        ...fact,
        canWrite: fact.scopeType !== "AGENCY" || canWriteAgency,
      })),
      forgetChatCount,
      canWriteAgency,
    });
  } catch {
    return NextResponse.json({ error: "Could not load chat memory." }, { status: 500 });
  }
}

export async function DELETE(req: NextRequest) {
  const { user, error } = await requireActiveUser();
  if (error) return error;
  try {
    const body = (await req.json().catch(() => ({}))) as { sessionId?: unknown };
    const sessionId = (typeof body.sessionId === "string" ? body.sessionId : req.nextUrl.searchParams.get("sessionId") ?? "").trim();
    if (!sessionId) return NextResponse.json({ error: "sessionId is required." }, { status: 400 });
    const session = await ownedSession(user.id, sessionId);
    if (!session) return NextResponse.json({ error: "Chat session not found." }, { status: 404 });
    if (!isAssistantKey(session.assistant)) return NextResponse.json({ ok: true, forgotten: 0 });
    const caller = await resolveMemoryCaller(user);
    const scopes = resolveChatMemoryScopes({ assistant: session.assistant, account: caller, sessionId: session.id });
    if (!scopes) return NextResponse.json({ ok: true, forgotten: 0 });
    const forgotten = await forgetSessionMemory(scopes.write, session.id, user.id, "Forgotten from chat");
    return NextResponse.json({ ok: true, forgotten });
  } catch {
    return NextResponse.json({ error: "Could not forget chat memory." }, { status: 500 });
  }
}
