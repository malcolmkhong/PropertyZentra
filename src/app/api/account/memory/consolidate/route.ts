/**
 * [INPUT]: requireActiveUser guard, AI_MEMORY consent, owned ChatSession lookup and processLatestChatSessionMemory service
 * [OUTPUT]: POST /api/account/memory/consolidate — manually consolidate the latest completed turn of an owned chat session
 * [POS]: manual review trigger of the account memory UI; caller identity and session ownership are resolved server-side only
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */
import { NextRequest, NextResponse } from "next/server";
import { requireActiveUser } from "@/lib/auth/server/session";
import { db } from "@/lib/core/db";
import { hasActiveConsent } from "@/features/consent";
import { processLatestChatSessionMemory } from "@/features/memory";
import { resolveChatMemoryScope } from "@/lib/ai/chat-memory-context";
import type { AssistantKey } from "@/lib/ai/assistants/types";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  const { user, error } = await requireActiveUser();
  if (error) return error;
  if (!(await hasActiveConsent(user.id, "AI_MEMORY"))) {
    return NextResponse.json(
      { error: "AI memory is switched off. Turn on AI memory in Account → AI & data consent first.", code: "AI_MEMORY_CONSENT_REQUIRED" },
      { status: 403 },
    );
  }
  const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  const requestedSessionId = typeof body.sessionId === "string" ? body.sessionId.trim() : "";
  const session = requestedSessionId
    ? await db.chatSession.findFirst({ where: { id: requestedSessionId, userId: user.id }, select: { id: true, assistant: true } })
    : await db.chatSession.findFirst({ where: { userId: user.id }, orderBy: { lastMessageAt: "desc" }, select: { id: true, assistant: true } });
  if (!session) return NextResponse.json({ error: "Chat session not found." }, { status: 404 });
  const assistant = session.assistant as AssistantKey;
  const scope = resolveChatMemoryScope({ assistant, account: { id: user.id, role: user.role }, sessionId: session.id });
  if (!scope) return NextResponse.json({ error: "Memory scope is not available for this session." }, { status: 400 });
  try {
    const result = await processLatestChatSessionMemory({
      scope,
      accountId: user.id,
      sessionId: session.id,
      assistant,
      forceProvider: true,
    });
    return NextResponse.json({ ok: true, ...result });
  } catch {
    return NextResponse.json({ error: "Could not consolidate memory." }, { status: 500 });
  }
}
