/**
 * [INPUT]: depends on chat message tables, AI_MEMORY consent, provider-neutral extraction and scoped consolidation
 * [OUTPUT]: exports consolidateChatTurn() and processLatestChatSessionMemory()
 * [POS]: post-turn orchestration of src/features/memory; reads only stored USER and ASSISTANT text, skips incomplete replies and withdrawn consent
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */
import { db } from "@/lib/core/db";
import { hasActiveConsent } from "@/features/consent";
import type { ConsolidationOutcome, MemoryScope } from "./types";
import { extractMemoryCandidates, type ExtractionMode } from "./extraction";
import { consolidateMemoryCandidates } from "./consolidation";

export type ChatMemoryConsolidationResult = {
  status: "processed" | "skipped";
  reason?: string;
  extraction?: ExtractionMode;
  candidates: number;
  outcomes: ConsolidationOutcome[];
};

function skipped(reason: string): ChatMemoryConsolidationResult {
  return { status: "skipped", reason, candidates: 0, outcomes: [] };
}

function incompleteReply(meta: string | null): boolean {
  if (!meta) return false;
  try {
    const parsed = JSON.parse(meta) as { failed?: boolean; partial?: boolean; stopped?: boolean };
    return parsed.failed === true || parsed.partial === true || parsed.stopped === true;
  } catch {
    return false;
  }
}

/** Consolidate one completed user/assistant turn from stored message text only. */
export async function consolidateChatTurn(input: {
  scope: MemoryScope;
  accountId: string;
  assistant: string;
  sessionId: string;
  userMessageId: string;
  assistantMessageId: string;
  allowProvider?: boolean;
  forceProvider?: boolean;
}): Promise<ChatMemoryConsolidationResult> {
  if (!(await hasActiveConsent(input.accountId, "AI_MEMORY"))) return skipped("consent");
  const rows = await db.chatMessage.findMany({
    where: { sessionId: input.sessionId, id: { in: [input.userMessageId, input.assistantMessageId] } },
    select: { id: true, role: true, content: true, meta: true },
  });
  const user = rows.find((row) => row.id === input.userMessageId && row.role === "USER");
  const assistant = rows.find((row) => row.id === input.assistantMessageId && row.role === "ASSISTANT");
  if (!user || !assistant || incompleteReply(assistant.meta)) return skipped("missing_turn");
  const userText = user.content.trim();
  const assistantText = assistant.content.trim();
  if (!userText || !assistantText) return skipped("empty_text");
  const extracted = await extractMemoryCandidates({
    userText,
    assistantText,
    userMessageId: user.id,
    assistantMessageId: assistant.id,
    assistant: input.assistant,
    chatSessionId: input.sessionId,
    userId: input.accountId,
    allowProvider: input.allowProvider,
    forceProvider: input.forceProvider,
  });
  if (extracted.candidates.length === 0) {
    return { status: "processed", extraction: extracted.mode, candidates: 0, outcomes: [] };
  }
  const outcomes = await consolidateMemoryCandidates({
    scope: input.scope,
    candidates: extracted.candidates,
    actorId: input.accountId,
    chatSessionId: input.sessionId,
    sourceMessageId: assistant.id,
  });
  return { status: "processed", extraction: extracted.mode, candidates: extracted.candidates.length, outcomes };
}

/** Manual "Consolidate now": process the latest completed turn of an owned chat session. */
export async function processLatestChatSessionMemory(input: {
  scope: MemoryScope;
  accountId: string;
  sessionId: string;
  assistant: string;
  allowProvider?: boolean;
  forceProvider?: boolean;
}): Promise<ChatMemoryConsolidationResult> {
  const rows = await db.chatMessage.findMany({
    where: { sessionId: input.sessionId, role: { in: ["USER", "ASSISTANT"] } },
    orderBy: { createdAt: "desc" },
    take: 8,
    select: { id: true, role: true, meta: true },
  });
  const assistantIndex = rows.findIndex((row) => row.role === "ASSISTANT" && !incompleteReply(row.meta));
  if (assistantIndex < 0) return skipped("no_messages");
  const assistant = rows[assistantIndex];
  const user = rows.slice(assistantIndex + 1).find((row) => row.role === "USER");
  if (!user) return skipped("no_messages");
  return consolidateChatTurn({
    scope: input.scope,
    accountId: input.accountId,
    assistant: input.assistant,
    sessionId: input.sessionId,
    userMessageId: user.id,
    assistantMessageId: assistant.id,
    allowProvider: input.allowProvider,
    forceProvider: input.forceProvider,
  });
}
