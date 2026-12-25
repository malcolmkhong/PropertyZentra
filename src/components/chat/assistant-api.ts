"use client";

/**
 * [INPUT]: depends on apiJson client, assistant/GenUI contracts and /api/ai/chat plus /api/account/memory/activity routes
 * [OUTPUT]: exports assistantSlug(), fetchCapabilities(), fetchSession(), postBlockEvent(), clearSessions(), fetchActionStatuses(), decideAction(), decideActions(), stopTurn(), saveFeedback(), fetchMemoryActivity() and discardMemoryActivity()
 * [POS]: typed client of the assistant chat API (DESIGN F6) used by the dock; scopes session calls by assistant and reads/dismisses memory activity without fact values
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 *
 * Typed client of the assistant chat API (DESIGN F6) used by the dock: capabilities, sessions,
 * confirmation-card actions, block interactions, reply feedback and memory activity. The streamed turn itself is in send-chat-turn.ts.
 */
import { apiJson } from "@/lib/core/api-client";
import type { ActionDecision, ActionStatus, AssistantKey, AssistantSlug, MessageFeedback } from "@/lib/ai/assistants/types";
import { BLOCKS_SINCE_PARAM, type BlockActionOutcome, type BlockEventError, type BlockEventRequest, type BlockEventResponse } from "@/lib/genui/types";
import type { Capabilities, SessionPayload } from "./chat-types";

export function assistantSlug(assistant: AssistantKey): AssistantSlug {
  return assistant.toLowerCase() as AssistantSlug;
}

/** Bootstrap of the dock; null when the dock must not show (signed out, not eligible, assistant off). */
export async function fetchCapabilities(assistant: AssistantKey): Promise<Capabilities | null> {
  const response = await fetch(`/api/ai/chat/capabilities?assistant=${assistantSlug(assistant)}`, { cache: "no-store" });
  if (!response.ok) return null;
  const capabilities = (await response.json()) as Capabilities;
  return capabilities.assistant?.enabled === false ? null : capabilities;
}

/** `blocksSince`: only the blocks changed since that server time (the previous read's `blocksAt`). */
export function fetchSession(assistant: AssistantKey, sessionId: string, blocksSince?: string): Promise<SessionPayload> {
  const since = blocksSince ? `&${BLOCKS_SINCE_PARAM}=${encodeURIComponent(blocksSince)}` : "";
  return apiJson<SessionPayload>(`/api/ai/chat/sessions/${sessionId}?assistant=${assistantSlug(assistant)}${since}`, { cache: "no-store" }, "Failed to load conversation");
}

/**
 * One block interaction (POST /api/ai/chat/blocks/[id]/events): a persisted state change, a re-read
 * or a proposed change. Errors come back as outcomes (409 carries the server's current block).
 */
export async function postBlockEvent(blockId: string, request: BlockEventRequest): Promise<BlockActionOutcome> {
  try {
    const response = await fetch(`/api/ai/chat/blocks/${encodeURIComponent(blockId)}/events`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(request),
    });
    const body = (await response.json().catch(() => ({}))) as Partial<BlockEventResponse & BlockEventError>;
    if (response.ok && body.block) return { ok: true, block: body.block, created: body.created, action: body.action };
    return { ok: false, code: body.code ?? "invalid_action", error: body.error ?? "", block: body.block };
  } catch {
    return { ok: false, code: "invalid_action", error: "" };
  }
}

/** Clears this assistant's chats only. */
export function clearSessions(assistant: AssistantKey): Promise<unknown> {
  return apiJson(`/api/ai/chat/sessions?assistant=${assistantSlug(assistant)}&all=true`, { method: "DELETE" });
}

/** Live status of the caller's cards. */
export async function fetchActionStatuses(ids: string[]): Promise<ActionStatus[]> {
  const data = await apiJson<{ actions: ActionStatus[] }>(`/api/ai/chat/actions?ids=${ids.map(encodeURIComponent).join(",")}`, { cache: "no-store" });
  return data.actions;
}

/** Result of a decision; `applying`: another request is carrying the action out right now (keep waiting). */
export type DecisionResult = { action: ActionStatus; applying?: boolean };

/** Confirm / submit / cancel / withdraw (owner) or approve / deny (admin) one card; repeats return the current state. */
export function decideAction(id: string, decision: ActionDecision, note?: string): Promise<DecisionResult> {
  return apiJson<DecisionResult>(`/api/ai/chat/actions/${encodeURIComponent(id)}`, {
    method: "POST",
    body: JSON.stringify({ decision, ...(note ? { note } : {}) }),
  });
}

/** "Submit all" / "Confirm all" for the cards of one reply. */
export async function decideActions(ids: string[], decision: ActionDecision): Promise<ActionStatus[]> {
  const data = await apiJson<{ actions: ActionStatus[] }>("/api/ai/chat/actions", { method: "POST", body: JSON.stringify({ ids, decision }) });
  return data.actions;
}

/**
 * Stop: asks the server to stop the turn running in this session (it keeps the finished steps and
 * stores a "Stopped" reply). `keepalive` lets the request go out even while the page is unloading.
 * Returns false when nothing was running any more (the reply was already stored).
 */
export async function stopTurn(sessionId: string): Promise<boolean> {
  const data = await apiJson<{ stopping: boolean }>("/api/ai/chat/stop", { method: "POST", body: JSON.stringify({ sessionId }), keepalive: true });
  return data.stopping;
}

/** Saves the 👍 / 👎 of a reply (null clears it). */
export function saveFeedback(messageId: string, value: MessageFeedback | null): Promise<unknown> {
  return apiJson(`/api/ai/chat/messages/${encodeURIComponent(messageId)}/feedback`, { method: "PUT", body: JSON.stringify({ value }) });
}

export type MemoryActivity = { drafts: { id: string; key: string }[]; count: number };

/** Pending memory drafts suggested by one owned chat session (ids/keys only, no values). */
export async function fetchMemoryActivity(sessionId: string): Promise<MemoryActivity> {
  const data = await apiJson<Partial<MemoryActivity>>(`/api/account/memory/activity?sessionId=${encodeURIComponent(sessionId)}`, { cache: "no-store" });
  return { drafts: Array.isArray(data.drafts) ? data.drafts : [], count: typeof data.count === "number" ? data.count : 0 };
}

/** Dismiss pending memory suggestion drafts for one owned chat session (notice Undo). */
export async function discardMemoryActivity(sessionId: string): Promise<{ discarded: number }> {
  const data = await apiJson<{ discarded?: number }>("/api/account/memory/activity", {
    method: "DELETE",
    body: JSON.stringify({ sessionId }),
  });
  return { discarded: typeof data.discarded === "number" ? data.discarded : 0 };
}
