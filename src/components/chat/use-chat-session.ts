"use client";

/**
 * [INPUT]: depends on session and memory-activity APIs, GenUI block types, session payloads and memory notice helpers
 * [OUTPUT]: exports useChatSession() and polling constants for the open session, messages, blocks, actions, usage and memory suggestion notice
 * [POS]: session state hook of the AI dock; restores drafts notice on load, preserves it across refreshes, and watches delayed replies/runs/blocks
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 *
 * Conversation state of the AI dock: the open session of this assistant, loading it, starting a
 * new one, watching for results that arrive later — approval decisions posted back, background
 * runs, GenUI blocks still changing (a run's progress card), and a reply still being written when
 * the page was reloaded mid-answer — and restoring the quiet memory suggestion notice for open drafts.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { errorMessage } from "@/lib/core/api-client";
import type { ActionStatus, AssistantKey, SessionUsage } from "@/lib/ai/assistants/types";
import { isLiveBlockStatus, type UiBlock } from "@/lib/genui/types";
import type { ApprovalOutcomes, BlockMap, ChatMessage, SessionPayload } from "./chat-types";
import { fetchMemoryActivity, fetchSession } from "./assistant-api";
import { memoryNoticeId, withMemoryNotice } from "./memory-notice";
import { blockMapOf, mergeBlocks, withAddedBlockIds } from "./chat-blocks";

/** Same as the chat route's maxDuration: a reply can still be on its way this long after the user's message. */
const REPLY_WAIT_MS = 300_000;
const REPLY_POLL_MS = 4_000;
/** Polling pace while something is waiting: quick at first, then slow for as long as the dock is open. */
export const FAST_POLL_MS = 10_000;
export const SLOW_POLL_MS = 60_000;
export const FAST_POLL_WINDOW_MS = 5 * 60_000;
/** Background runs post their result as a new message we cannot match to the run; stop watching after this long. */
const BACKGROUND_RUN_WATCH_MS = 30 * 60_000;

/** Approvals that were decided later in the conversation — executed, failed or rejected (the runner posts a message with the same approvalId). */
export function approvalOutcomes(messages: ChatMessage[]): ApprovalOutcomes {
  const outcomes: ApprovalOutcomes = new Map();
  for (const message of messages) {
    for (const toolCall of message.meta?.tools ?? []) {
      if (toolCall.approvalId && !toolCall.pending && (toolCall.approved || toolCall.rejected || toolCall.failed)) outcomes.set(toolCall.approvalId, toolCall);
    }
  }
  return outcomes;
}

/** The user's message has no reply yet and the server may still be writing it (page reloaded mid-answer). */
function replyStillComing(messages: ChatMessage[]): boolean {
  const last = messages[messages.length - 1];
  return !!last && last.role === "USER" && Date.now() - new Date(last.createdAt).getTime() < REPLY_WAIT_MS;
}

/**
 * @param latestSessionId the chat to reopen once when the dock first opens — a linked chat or the user's most
 *   recent one with this assistant (null: none, undefined: not known yet); never again after "New chat".
 * @param sending a message is being answered right now — the reply arrives through the stream, so watching pauses.
 */
export function useChatSession(assistant: AssistantKey, open: boolean, latestSessionId: string | null | undefined, sending: boolean) {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [sessionId, setSessionId] = useState<string | null>(null);
  /** the server's running totals of the open chat (absent until the assistants API sends them) */
  const [sessionUsage, setSessionUsage] = useState<SessionUsage | null>(null);
  /** card statuses as stored when the session was read */
  const [storedActions, setStoredActions] = useState<Record<string, ActionStatus>>({});
  const [waitingForReply, setWaitingForReply] = useState(false);
  /** the conversation's GenUI blocks (stream, session reads, interactions); highest rev kept */
  const [blocks, setBlocks] = useState<BlockMap>({});
  /** server time of the last session read: the next read asks only for blocks changed since */
  const blocksAt = useRef<string | null>(null);
  const restoredLatest = useRef(false);
  const watchingSince = useRef(Date.now());
  /**
   * Bumped whenever the conversation is switched (load, "New chat", a message sent): a session
   * read that started earlier must not overwrite what the user moved on to (F8: a slow restore
   * used to bring the old conversation back right after "New chat").
   */
  const conversationVersion = useRef(0);

  const outcomes = useMemo(() => approvalOutcomes(messages), [messages]);
  /** pre-W7 approval requests (no confirmation card) still waiting for a decision */
  const legacyAwaiting = messages.some((message) =>
    message.meta?.tools?.some((toolCall) => !toolCall.action && toolCall.pending && !(toolCall.approvalId && outcomes.has(toolCall.approvalId))),
  );
  const backgroundRunning = messages.some(
    (message) => Date.now() - new Date(message.createdAt).getTime() < BACKGROUND_RUN_WATCH_MS && message.meta?.tools?.some((toolCall) => toolCall.running),
  );
  /** a block still changes on the server (a run's progress card) */
  const blocksLive = Object.values(blocks).some((block) => isLiveBlockStatus(block.status));

  /** `replaceMessages`: a full read of another (or the same) chat — its blocks replace the kept ones too. */
  const applyPayload = useCallback((data: SessionPayload, replaceMessages: boolean) => {
    // replace only when something was added, so a secret shown once is not swapped for its masked copy
    setMessages((current) => {
      const next = replaceMessages || data.messages.length !== current.length ? data.messages : [...current];
      if (replaceMessages) return next;
      const noticeId = memoryNoticeId(data.session.id);
      const kept = current.find((message) => message.id === noticeId);
      return kept && !next.some((message) => message.id === noticeId) ? [...next, kept] : next;
    });
    setSessionUsage(data.usage ?? null);
    if (data.actions) setStoredActions(data.actions);
    setWaitingForReply(replyStillComing(data.messages));
    if (replaceMessages) setBlocks(blockMapOf(data.blocks));
    else if (data.blocks?.length) setBlocks((current) => mergeBlocks(current, data.blocks!));
    blocksAt.current = data.blocksAt ?? null;
  }, []);

  /** `quiet`: a chat opened on its own (latest chat, a link) that cannot be read just stays closed. */
  const loadSession = useCallback(async (id: string, quiet = false) => {
    const version = ++conversationVersion.current;
    try {
      const [data, activity] = await Promise.all([
        fetchSession(assistant, id),
        fetchMemoryActivity(id).catch(() => null),
      ]);
      if (version !== conversationVersion.current) return;
      setSessionId(data.session.id);
      setStoredActions(data.actions ?? {});
      applyPayload({ ...data, messages: withMemoryNotice(data.messages, data.session.id, activity?.count ?? 0) }, true);
      watchingSince.current = Date.now();
    } catch (error) {
      if (!quiet) toast.error(errorMessage(error, "Failed to load conversation"));
    }
  }, [assistant, applyPayload]);

  /** Read the open session again now (a card was decided: its result message is posted into the chat); only changed blocks come back. */
  const refresh = useCallback(async (): Promise<boolean> => {
    if (!sessionId) return false;
    const version = conversationVersion.current;
    try {
      const data = await fetchSession(assistant, sessionId, blocksAt.current ?? undefined);
      if (version === conversationVersion.current) applyPayload(data, false);
      return true;
    } catch {
      return false;
    }
  }, [assistant, sessionId, applyPayload]);

  /**
   * Blocks from the stream or an interaction. `force`: replace regardless of rev (an optimistic
   * change rolled back, the server's block after a conflict). `addedAfter`: the new blocks join the
   * reply that holds that block (a proposed change's card).
   */
  const updateBlocks = useCallback((changed: readonly UiBlock[], options: { force?: boolean; addedAfter?: string } = {}) => {
    setBlocks((current) => mergeBlocks(current, changed, options.force));
    const { addedAfter } = options;
    if (addedAfter) setMessages((current) => withAddedBlockIds(current, addedAfter, changed.map((block) => block.id).filter((id) => id !== addedAfter)));
  }, []);

  // reopen the latest conversation the first time the dock opens (F8: not after "New chat")
  useEffect(() => {
    if (!open || restoredLatest.current || latestSessionId === undefined) return;
    restoredLatest.current = true;
    if (latestSessionId && !sessionId) void loadSession(latestSessionId, true);
  }, [open, latestSessionId, sessionId, loadSession]);

  // watch for results that arrive later; the timer re-arms after every refresh (messages change)
  useEffect(() => {
    if (!open || sending || !sessionId || !(waitingForReply || legacyAwaiting || backgroundRunning || blocksLive)) return;
    const recent = Date.now() - watchingSince.current < FAST_POLL_WINDOW_MS;
    // a reply still being written, or a run's progress card in its first minutes: every 4 s (only changed blocks are read)
    const delay = waitingForReply || (blocksLive && recent) ? REPLY_POLL_MS : recent ? FAST_POLL_MS : SLOW_POLL_MS;
    const timer = setTimeout(() => {
      // a failed read re-arms the timer too, so watching continues quietly
      void refresh().then((read) => { if (!read) setMessages((current) => [...current]); });
    }, delay);
    return () => clearTimeout(timer);
  }, [open, sending, sessionId, waitingForReply, legacyAwaiting, backgroundRunning, blocksLive, messages, refresh]);

  /** Start watching again from now (a reply came back with an approval request or a background run). */
  const watchFromNow = useCallback(() => {
    watchingSince.current = Date.now();
  }, []);

  // a message being sent takes over the conversation from any session read still under way
  useEffect(() => {
    if (sending) conversationVersion.current++;
  }, [sending]);

  const newChat = useCallback(() => {
    conversationVersion.current++;
    setSessionId(null);
    setMessages([]);
    setSessionUsage(null);
    setStoredActions({});
    setWaitingForReply(false);
    setBlocks({});
    blocksAt.current = null;
  }, []);

  return {
    messages, setMessages, sessionId, setSessionId, loadSession, refresh, newChat,
    outcomes, legacyAwaiting, waitingForReply, watchFromNow,
    sessionUsage, setSessionUsage, storedActions,
    blocks, updateBlocks,
  };
}
