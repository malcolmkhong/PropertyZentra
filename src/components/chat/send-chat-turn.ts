"use client";

/**
 * [INPUT]: depends on POST /api/ai/chat and shared chat/GenUI contract types
 * [OUTPUT]: exports sendChatTurn(), TurnPayload, TurnReply and TurnResult
 * [POS]: client transport for one chat turn; sends attachments as a structured file array, reads the server's memoryPending hint, and never concatenates attachment text into the prompt
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 *
 * Sends one message to POST /api/ai/chat and reads the reply as it is worked on
 * (newline-delimited JSON: started → thinking / reasoning_delta / step_started / block_start /
 * step_finished / block_patch / block_end / action_proposed … → message or error).
 */
import type { AssistantSlug, ModelChoice, SessionUsage } from "@/lib/ai/assistants/types";
import type { BlockTurnContext, UiBlock } from "@/lib/genui/types";
import type { ChatMessage, TurnProgressEvent } from "./chat-types";

/** `context`: the message comes from a block's `prompt` action ("Compare these" on b1). */
export type TurnPayload = { assistant: AssistantSlug; message: string; language: string; sessionId?: string; model?: ModelChoice; context?: BlockTurnContext; /** structured text attachments; the server screens each file before prompt use */ attachments?: { name: string; text: string }[] };

/** Final `message` event: the stored reply (with its blocks) plus the chat's running totals and the balance after the charge. */
export type TurnReply = {
  sessionId: string;
  message: ChatMessage;
  /** the reply's GenUI blocks, final, in seq order (ids listed in `message.meta.ui`) */
  blocks?: UiBlock[];
  session?: SessionUsage;
  /** `free`: this reply was one of the free messages of the day; `freeMessagesLeft`: left after it */
  /** `freeResetsAt`: when the daily free messages reset (next Malaysia midnight, ISO) */
  credits?: { balanceAfter: number | null; free?: boolean; dailyFreeMessages?: number; freeMessagesLeft?: number; freeResetsAt?: string };
  /** true only when post-turn memory extraction may create drafts for this reply */
  memoryPending?: boolean;
};

export type TurnResult =
  | ({ type: "message" } & TurnReply)
  /**
   * `delivered`: the server accepted the message (it is stored) — the failure happened while it
   * was answering. `interrupted`: the connection dropped or the user pressed Stop; the server stops
   * before its next AI call or step and stores a "Stopped" reply with the steps finished so far.
   */
  | { type: "error"; error?: string; code?: string; balanceSen?: number; delivered: boolean; interrupted?: boolean; sessionId?: string; retryAfterMs?: number; freeResetsAt?: string };

/** Failure body / stream event: `AI_UNAVAILABLE` (the AI is down: not counted), `TOO_FAST` (+ retryAfterMs), `INSUFFICIENT_CREDITS` (+ balance, freeResetsAt). */
type ErrorBody = { error?: string; code?: string; balanceSen?: number; retryAfterMs?: number; freeResetsAt?: string };

export async function sendChatTurn(payload: TurnPayload, onProgress: (event: TurnProgressEvent) => void, signal?: AbortSignal): Promise<TurnResult> {
  let response: Response;
  try {
    response = await fetch("/api/ai/chat", {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/x-ndjson" },
      body: JSON.stringify(payload),
      signal,
    });
  } catch {
    // Stop before the reply started (the request is cancelled with it) or no connection
    return { type: "error", delivered: false, interrupted: signal?.aborted || undefined };
  }
  // validation, credit and session errors are answered before the turn starts, as plain JSON
  if (!response.ok || !response.body) {
    const data = (await response.json().catch(() => ({}))) as ErrorBody;
    return { type: "error", error: data.error, code: data.code, balanceSen: data.balanceSen, retryAfterMs: data.retryAfterMs, freeResetsAt: data.freeResetsAt, delivered: false };
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let sessionId: string | undefined;
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      let lineEnd: number;
      while ((lineEnd = buffer.indexOf("\n")) >= 0) {
        const line = buffer.slice(0, lineEnd).trim();
        buffer = buffer.slice(lineEnd + 1);
        if (!line) continue;
        const event = JSON.parse(line) as TurnProgressEvent | ({ type: "message" } & TurnReply) | ({ type: "error" } & ErrorBody);
        if (event.type === "message") return event;
        if (event.type === "error") return { type: "error", error: event.error, code: event.code, balanceSen: event.balanceSen, delivered: true, sessionId };
        if (event.type === "started") sessionId = event.sessionId;
        onProgress(event);
      }
    }
  } catch {
    // connection dropped or stopped mid-answer — handled below
  }
  return { type: "error", delivered: true, interrupted: true, sessionId };
}
