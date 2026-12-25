/**
 * [INPUT]: requires active-user session, owned ChatSession, assistant actor role, listAccessibleKnowledge and latest reply meta
 * [OUTPUT]: GET /api/ai/chat/sessions/[id]/knowledge returns available role documents, KB availability and the latest reply's citation metadata
 * [POS]: ownership-guarded knowledge context endpoint; never returns chunk text or client-selected scope
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */
import { NextResponse } from "next/server";
import { requireActiveUser } from "@/lib/auth/server/session";
import { db } from "@/lib/core/db";
import { isAssistantKey, ASSISTANT_ACTOR_ROLE } from "@/lib/ai/assistants/types";
import { knowledgeRoleForActor, listAccessibleKnowledge } from "@/features/knowledge-base";
import { parseObj } from "@/lib/core/format";
import type { ChatKnowledgeMeta } from "@/lib/ai/chat-context";

export const dynamic = "force-dynamic";

type RouteContext = { params: Promise<{ id: string }> };

export async function GET(_req: Request, ctx: RouteContext) {
  const { user, error } = await requireActiveUser();
  if (error) return error;
  const { id } = await ctx.params;
  const session = await db.chatSession.findFirst({
    where: { id, userId: user.id },
    select: { id: true, assistant: true },
  });
  if (!session) return NextResponse.json({ error: "Chat session not found" }, { status: 404 });
  if (!isAssistantKey(session.assistant)) {
    return NextResponse.json({ available: false, documents: [], lastReply: null });
  }
  const actorRole = ASSISTANT_ACTOR_ROLE[session.assistant];
  const listed = await listAccessibleKnowledge({ role: knowledgeRoleForActor(actorRole), userId: user.id }, 20);
  const latest = await db.chatMessage.findFirst({
    where: { sessionId: session.id, role: "ASSISTANT" },
    orderBy: { createdAt: "desc" },
    select: { meta: true },
  });
  const lastReply = parseObj<{ knowledge?: ChatKnowledgeMeta }>(latest?.meta, {}).knowledge ?? null;
  return NextResponse.json({
    available: !listed.unavailable,
    documents: listed.documents,
    lastReply,
  });
}
