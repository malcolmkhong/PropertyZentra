/**
 * [INPUT]: depends on ChatMessage local notice contract only
 * [OUTPUT]: exports memoryNoticeId() and withMemoryNotice() for the dock's quiet memory suggestion notice
 * [POS]: client-only helper shared by live turns and session loads; notice is never stored in the database
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */
import type { ChatMessage } from "./chat-types";

export function memoryNoticeId(sessionId: string): string {
  return `memory-notice-${sessionId}`;
}

/** Adds or updates (or removes when count is zero) the local memory suggestion notice for one session. */
export function withMemoryNotice(messages: ChatMessage[], sessionId: string, count: number): ChatMessage[] {
  const id = memoryNoticeId(sessionId);
  if (count <= 0) return messages.filter((message) => message.id !== id);
  const notice: ChatMessage = {
    id,
    role: "SYSTEM",
    content: "",
    meta: { notice: "memory_suggestion", memoryDraftCount: count, memorySessionId: sessionId },
    createdAt: new Date().toISOString(),
  };
  return messages.some((message) => message.id === id)
    ? messages.map((message) => (message.id === id ? notice : message))
    : [...messages, notice];
}
