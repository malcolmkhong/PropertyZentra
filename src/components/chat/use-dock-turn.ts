"use client";

/**
 * [INPUT]: depends on dock chat transport, chat types, stream events and shared chat limits
 * [OUTPUT]: exports useDockTurn(), which sends messages with structured attachments, tracks live turns, stop, credits and errors, and polls memory activity only when the reply reports memoryPending
 * [POS]: hook orchestrating one dock turn; checks message plus attachment length client-side and leaves server-side validation/screening authoritative
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 *
 * Sending a message from the dock and showing the reply while it is worked on: the live steps,
 * GenUI blocks and cards, Stop (the server stops too and stores a "Stopped" reply — Q1/N2), the stored reply with its
 * usage, the chat totals and the balance after the charge, and the "credits too low" state (one
 * notice, the real balance — F19). A second Send while one is starting is ignored (N12). Messages
 * are at least 3 s apart (G15: the Send button counts down; the server answers TOO_FAST otherwise),
 * and an AI outage shows one friendly line — that message did not count (G14).
 */
import { useCallback, useEffect, useRef, useState } from "react";
import type { AssistantKey, ModelChoice, SessionUsage } from "@/lib/ai/assistants/types";
import { CHAT_MESSAGE_MAX_LENGTH, type ChatLanguage, type ChatStrings } from "@/lib/chat/chat-i18n";
import { applyBlockEvent, isBlockStreamEvent, type BlockTurnContext, type UiBlock } from "@/lib/genui/types";
import type { Attachment, ChatMessage, LiveStepReasoning, LiveTurn, TurnProgressEvent } from "./chat-types";
import { assistantSlug, fetchMemoryActivity, stopTurn } from "./assistant-api";
import { withMemoryNotice } from "./memory-notice";
import { sendChatTurn, type TurnReply } from "./send-chat-turn";

/** Poll offsets after a reply: consolidation runs in after(), so drafts may appear a few seconds later. */
const MEMORY_ACTIVITY_DELAYS_MS = [1600, 3800, 7000] as const;

/** Shortest gap between two messages (the server's limit: 1 message / 3 s per user). */
export const SEND_SPACING_MS = 3_000;

/** The live reply with step `index`'s reasoning replaced. */
function withReasoning(turn: LiveTurn, index: number, next: LiveStepReasoning): LiveTurn {
  const reasoning = [...turn.reasoning];
  reasoning[index] = next;
  return { ...turn, reasoning };
}

/** The live reply after one progress event of the turn (exported for tests). */
export function advanceLiveTurn(turn: LiveTurn, event: TurnProgressEvent): LiveTurn {
  if (isBlockStreamEvent(event)) {
    // stale revs are ignored; a block_end without a block_start (a table, a card) inserts the block
    const id = event.type === "block_patch" ? event.id : event.block.id;
    const block = applyBlockEvent(turn.blocks[id], event);
    return block && block !== turn.blocks[id] ? { ...turn, blocks: { ...turn.blocks, [id]: block } } : turn;
  }
  switch (event.type) {
    case "thinking": {
      // a new AI call for the next step: reasoning of an earlier attempt at it is dropped
      const current = turn.reasoning[turn.steps.length];
      const next = current?.text ? withReasoning(turn, turn.steps.length, { text: "", round: current.round + 1 }) : turn;
      return { ...next, openSteps: 0 };
    }
    case "reasoning_delta": {
      const current = turn.reasoning[event.step] ?? { text: "", round: 0 };
      return withReasoning(turn, event.step, { ...current, text: current.text + event.text });
    }
    case "step_started":
      return { ...turn, steps: [...turn.steps, event.step], openSteps: turn.openSteps + 1 };
    case "step_finished": {
      // parallel reads start together and finish in call order: the oldest open step is the one that finished
      if (turn.openSteps === 0) return turn;
      const index = turn.steps.length - turn.openSteps;
      return { ...turn, steps: turn.steps.map((step, at) => (at === index ? event.step : step)), openSteps: turn.openSteps - 1 };
    }
    case "action_proposed":
      return { ...turn, actions: [...turn.actions, event.action] };
    default:
      return turn;
  }
}

type Conversation = {
  sessionId: string | null;
  setSessionId: (id: string) => void;
  setMessages: React.Dispatch<React.SetStateAction<ChatMessage[]>>;
  setSessionUsage: (usage: SessionUsage | null) => void;
  loadSession: (id: string) => Promise<void>;
  watchFromNow: () => void;
  /** keeps the stored reply's blocks (the final `message` event) */
  updateBlocks: (blocks: readonly UiBlock[]) => void;
};

export function useDockTurn({ assistant, language, model, live, conversation, t, onReplied }: {
  assistant: AssistantKey;
  language: ChatLanguage;
  /** the model choice sent with the message (undefined: the assistant offers no choice) */
  model: ModelChoice | undefined;
  /** the reply being worked on (owned by the dock: the session watcher pauses while it runs) */
  live: [LiveTurn | null, React.Dispatch<React.SetStateAction<LiveTurn | null>>];
  conversation: Conversation;
  t: ChatStrings;
  /** a reply arrived: refresh what depends on it (session list, balance, free messages left) */
  onReplied: (reply: TurnReply) => void;
}) {
  const [liveTurn, setLiveTurn] = live;
  const [error, setError] = useState<string | null>(null);
  const [newestId, setNewestId] = useState<string | null>(null);
  const [balanceSen, setBalanceSen] = useState<number | null>(null);
  const [lowCredits, setLowCredits] = useState(false);
  /** free messages left today, as the last reply reported them (null: use the capabilities' number) */
  const [freeMessagesLeft, setFreeMessagesLeft] = useState<number | null>(null);
  /** when the free messages reset, as the server last said (null: the capabilities' time / next Malaysia midnight) */
  const [freeResetsAt, setFreeResetsAt] = useState<string | null>(null);
  /** Send waits until this time (ms): too soon after the last message (G15) */
  const [waitUntil, setWaitUntil] = useState<number | null>(null);
  const lastSentAt = useRef(0);
  /** Stop was pressed: the dock waits for the stored "Stopped" reply */
  const [stopping, setStopping] = useState(false);
  const abort = useRef<AbortController | null>(null);
  /** set synchronously on Send: a fast double-click must not start a second request before state updates (N12) */
  const inFlight = useRef(false);
  /** the session the running turn writes to (known from the "started" event; null for a new chat until then) */
  const turnSessionId = useRef<string | null>(null);
  const sending = liveTurn !== null;
  const { sessionId, setSessionId, setMessages, setSessionUsage, loadSession, watchFromNow, updateBlocks } = conversation;
  const activityTimers = useRef<ReturnType<typeof setTimeout>[]>([]);
  const activityGeneration = useRef(0);

  const clearActivityWatch = useCallback(() => {
    activityGeneration.current += 1;
    for (const timer of activityTimers.current) clearTimeout(timer);
    activityTimers.current = [];
  }, []);

  useEffect(() => () => clearActivityWatch(), [clearActivityWatch]);

  /** Watches for drafts suggested by this reply and adds the quiet review notice when any appear. */
  const watchMemoryActivity = useCallback((sessionIdToWatch: string) => {
    clearActivityWatch();
    const generation = activityGeneration.current;
    const check = async (index: number) => {
      if (generation !== activityGeneration.current) return;
      try {
        const activity = await fetchMemoryActivity(sessionIdToWatch);
        if (generation !== activityGeneration.current) return;
        if (activity.count > 0) {
          setMessages((current) => withMemoryNotice(current, sessionIdToWatch, activity.count));
          return;
        }
      } catch {
        // A failed activity read must not disturb the reply; the memory page still shows drafts.
      }
      if (index + 1 < MEMORY_ACTIVITY_DELAYS_MS.length) {
        const timer = setTimeout(() => void check(index + 1), MEMORY_ACTIVITY_DELAYS_MS[index + 1] - MEMORY_ACTIVITY_DELAYS_MS[index]);
        activityTimers.current.push(timer);
      }
    };
    const first = setTimeout(() => void check(0), MEMORY_ACTIVITY_DELAYS_MS[0]);
    activityTimers.current.push(first);
  }, [clearActivityWatch, setMessages]);

  /**
   * Sends `typed` (with the attachment); returns false when nothing was sent and the text should stay in the box.
   * `context`: the message comes from a block's `prompt` action (the server adds a platform note for the model).
   */
  const send = useCallback(async (typed: string, attachment: Attachment, context?: BlockTurnContext): Promise<boolean> => {
    const message = typed.trim();
    if (!message || sending || inFlight.current) return false;
    const attachments = attachment ? [{ name: attachment.name, text: attachment.text }] : undefined;
    // checked before anything is cleared, so the typed text stays in the box (F17)
    if (message.length + (attachment ? attachment.text.length : 0) > CHAT_MESSAGE_MAX_LENGTH) { setError(t.messageTooLong); return false; }
    if (!navigator.onLine) { setError(t.offline); return false; }
    // too soon after the last message: the Send button counts down instead of an error (G15)
    if (Date.now() - lastSentAt.current < SEND_SPACING_MS) { setWaitUntil(lastSentAt.current + SEND_SPACING_MS); return false; }
    lastSentAt.current = Date.now();

    inFlight.current = true;
    turnSessionId.current = sessionId;
    const localId = `local-${Date.now()}`;
    setError(null);
    setStopping(false);
    setLiveTurn({ steps: [], openSteps: 0, actions: [], reasoning: [], blocks: {} });
    setMessages((current) => [...current, { id: localId, role: "USER", content: message + (attachment ? `\n\n[Attached file: ${attachment.name}]` : ""), createdAt: new Date().toISOString() }]);
    abort.current = new AbortController();
    const result = await sendChatTurn(
      { assistant: assistantSlug(assistant), message, language, ...(attachments ? { attachments } : {}), ...(sessionId ? { sessionId } : {}), ...(model ? { model } : {}), ...(context ? { context } : {}) },
      (event) => {
        if (event.type === "started") {
          turnSessionId.current = event.sessionId;
          setSessionId(event.sessionId);
        } else setLiveTurn((turn) => (turn ? advanceLiveTurn(turn, event) : turn));
      },
      abort.current.signal,
    );
    abort.current = null;
    inFlight.current = false;
    setLiveTurn(null);

    if (result.type === "message") {
      setStopping(false);
      setSessionId(result.sessionId);
      updateBlocks(result.blocks ?? []);
      setMessages((current) => [...current, result.message]);
      setNewestId(result.message.id);
      if (result.session) setSessionUsage(result.session);
      if (typeof result.credits?.balanceAfter === "number") setBalanceSen(result.credits.balanceAfter);
      if (typeof result.credits?.freeMessagesLeft === "number") setFreeMessagesLeft(result.credits.freeMessagesLeft);
      if (result.credits?.freeResetsAt) setFreeResetsAt(result.credits.freeResetsAt);
      setLowCredits(false);
      if (result.message.meta?.tools?.some((toolCall) => toolCall.pending || toolCall.running)) watchFromNow();
      onReplied(result);
      if (result.memoryPending) watchMemoryActivity(result.sessionId);
      return true;
    }
    if (result.interrupted && result.sessionId) {
      // the connection dropped or Stop was pressed: the server stops, keeps the finished steps and
      // stores the reply — read the session as stored (it keeps watching until that reply is there)
      void loadSession(result.sessionId);
      return true;
    }
    setStopping(false);
    if (result.code === "TOO_FAST") {
      // nothing was stored or counted: the text goes back into the box and Send counts down
      setWaitUntil(Date.now() + (result.retryAfterMs ?? SEND_SPACING_MS));
    } else if (result.code === "AI_UNAVAILABLE") {
      // the AI is down: never the provider's words; a reply already stored says it (read the chat)
      if (result.delivered && result.sessionId) void loadSession(result.sessionId);
      else setError(t.aiBreak);
    } else if (result.code === "INSUFFICIENT_CREDITS") {
      setLowCredits(true);
      if (result.freeResetsAt) setFreeResetsAt(result.freeResetsAt);
      if (typeof result.balanceSen === "number") setBalanceSen(result.balanceSen);
      setFreeMessagesLeft(0);
      setMessages((current) => [
        ...current.filter((chatMessage) => chatMessage.meta?.notice !== "insufficient_credits"),
        { id: `notice-${Date.now()}`, role: "SYSTEM", content: t.insufficientCredits, meta: { notice: "insufficient_credits" }, createdAt: new Date().toISOString() },
      ]);
    } else if (!result.interrupted) {
      setError(result.error || t.errorGeneric);
    }
    if (!result.delivered) {
      // nothing was stored: take the message back out of the conversation; the caller gives the text back (F17)
      setMessages((current) => current.filter((chatMessage) => chatMessage.id !== localId));
      return false;
    }
    return true;
  }, [assistant, language, model, sessionId, sending, t, setLiveTurn, setSessionId, setMessages, setSessionUsage, loadSession, watchFromNow, updateBlocks, onReplied, watchMemoryActivity]);

  /**
   * Stop: cancels the stream (the server sees the disconnect and stops before its next AI call or
   * step) and also tells the server directly, in case the stream is no longer attached to the turn.
   * The stored "Stopped" reply then appears through the session read.
   */
  const stop = useCallback(() => {
    if (!abort.current) return;
    setStopping(true);
    abort.current.abort();
    const id = turnSessionId.current;
    if (id) stopTurn(id).catch(() => { /* the aborted stream stops the turn as well */ });
  }, []);

  return { liveTurn, sending, stopping, error, setError, newestId, send, stop, balanceSen, setBalanceSen, lowCredits, freeMessagesLeft, freeResetsAt, waitUntil };
}
