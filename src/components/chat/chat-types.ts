/**
 * [INPUT]: depends on assistant, GenUI and chat i18n contract types only
 * [OUTPUT]: exports dock message, attachment, live-turn, session and capability types, including memory status, reply contextMeta/knowledge metadata and notice session metadata
 * [POS]: client-side contract mirror for /api/ai/chat responses, stream events and stored message meta
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 *
 * Shapes shared by the AI dock components (mirror the /api/ai/chat responses and stream events).
 */
import type { ChatLanguage } from "@/lib/chat/chat-i18n";
import type { ActionProposal, ActionState, ActionStatus, CapabilitiesAssistant, ChatUsage, MessageFeedback, SessionUsage } from "@/lib/ai/assistants/types";
import type { BlockStreamEvent, ReplyUiMeta, SessionBlocksPayload, UiBlock } from "@/lib/genui/types";
import type { ChatContextMeta, ChatKnowledgeMeta } from "@/lib/ai/chat-context";

// ---------------------------------------------------------------------------
// Messages and steps
// ---------------------------------------------------------------------------

export type ToolRecord = {
  tool: string;
  title: string;
  catalogId?: string;
  /** the AI's one-sentence reason for this step */
  thought?: string;
  /** the provider's own reasoning behind this step (trimmed, secrets masked) */
  reasoning?: string;
  input?: Record<string, unknown>;
  /** the tool's plain-language result line */
  summary?: string;
  output?: unknown;
  table?: { columns: string[]; rows: (string | number)[][] };
  images?: { url: string; alt: string }[];
  link?: string;
  /** the page name of `link` ("Leads"); older records have none — see `linkChipLabel` */
  linkLabel?: string;
  error?: string;
  forbidden?: boolean;
  pending?: boolean;
  running?: boolean;
  approvalId?: string;
  rejected?: boolean;
  approved?: boolean;
  /** approved, but running it failed (the approval is marked FAILED) */
  failed?: boolean;
  /** the step prepared a change for the user's review (confirmation card) */
  action?: ActionProposal;
};

/** Local notices shown between messages (never stored). */
export type DockNotice = "insufficient_credits" | "model_switch" | "memory_suggestion";

/** Saved facts used in a reply: ids, retrieval layer and scope source only (never fact values). */
export type ChatMemoryMeta = {
  used: { id: string; layer: "core" | "relevant"; source: "private" | "agency" | "admin" }[];
  totalTokens?: number;
  summaryUsed?: boolean;
};

export type ChatMessage = {
  id: string;
  role: "USER" | "ASSISTANT" | "SYSTEM";
  content: string;
  meta?: {
    tools?: ToolRecord[];
    /** the provider's own reasoning behind the final answer */
    reasoning?: string;
    model?: string;
    promptTokens?: number;
    completionTokens?: number;
    costUsd?: number;
    /** the language the reply was written in (follows the user's message) */
    language?: ChatLanguage;
    /** per-message usage: model, tokens, credits charged (null = not charged), price used, Auto's pick */
    usage?: ChatUsage;
    /** saved facts used in this answer: ids, layer and source only */
    memory?: ChatMemoryMeta;
    /** context token split and retrieval failure flags of this reply */
    contextMeta?: ChatContextMeta;
    /** knowledge-base citations and unavailable state of this reply */
    knowledge?: ChatKnowledgeMeta;
    /** the model stopped answering; the reply lists the finished steps */
    partial?: boolean;
    /** slugs of the found listings the answer names (newer replies): only they get the listing card and photos */
    mentionedListings?: string[];
    /** the user pressed Stop: the reply lists the steps done before it (only finished AI calls are charged) */
    stopped?: boolean;
    /** nothing could be done; the reply is the friendly failure notice */
    failed?: boolean;
    /** why: "AI_UNAVAILABLE" = the AI provider was down (the message did not count) */
    failure?: string;
    /** the user's 👍 / 👎 on this reply */
    feedback?: MessageFeedback | null;
    /** the platform posted the result of a confirmation card (its card shows the status) */
    actionResult?: { approvalId: string; state: ActionState };
    /** a local notice (SYSTEM rows the dock adds itself) */
    notice?: DockNotice;
    /** number of pending memory drafts suggested by a chat turn (memory_suggestion notice) */
    memoryDraftCount?: number;
    /** session whose pending memory suggestions the notice belongs to */
    memorySessionId?: string;
    /** the reply's GenUI blocks, in order (replies without it render through the legacy adapter) */
    ui?: ReplyUiMeta;
    /** a background run's result post: the run (`owner.ref` of its progress block) and that block's id when known */
    blockRef?: string;
    blockId?: string;
    /** a user message sent from a block's `prompt` action */
    context?: { blockId: string; alias: string; component: string; action: string; note?: string };
    /** validated text attachments stored with a user message */
    attachments?: { name: string; text: string }[];
  } | null;
  createdAt: string;
};

export type ChatSessionSummary = { id: string; title: string; lastMessageAt: string; creditsSen?: number };

export type Capabilities = {
  user: { id: string; name: string; email: string; role: "ADMIN" | "AGENT" | "USER" };
  /** absent until the assistants API is live: the dock then uses its built-in names and starters */
  assistant?: CapabilitiesAssistant;
  tools: { name: string; title: string; catalogId: string; description: string; argsHint: string }[];
  /** memory status for the dock header badge (server-derived scope and consent) */
  memory?: { enabled: boolean; activeCount: number };
  /** `charged`: this user pays credits on this assistant (credits on, role not exempt, the assistant charges) */
  credits: {
    enabled: boolean; exempt: boolean; charged?: boolean; balanceSen: number; priceSenPer1k?: number | null;
    /** free messages per Malaysia day for a paying user (0 = none) and how many are left today */
    dailyFreeMessages?: number; freeMessagesLeft?: number;
    /** next reset of the free messages (Malaysia midnight, ISO) */
    freeResetsAt?: string;
  };
  sessions: ChatSessionSummary[];
};

/** GET /api/ai/chat/sessions/[id] (`blocks`: with `?blocksSince=` only the blocks changed since then) */
export type SessionPayload = {
  session: { id: string; title?: string; language?: string };
  messages: ChatMessage[];
  usage?: SessionUsage;
  actions?: Record<string, ActionStatus>;
} & Partial<SessionBlocksPayload>;

/** The conversation's GenUI blocks by id (highest rev kept); a reply lists its ids in `meta.ui.blocks`. */
export type BlockMap = Readonly<Record<string, UiBlock>>;

export type Attachment = { name: string; text: string } | null;

/** Progress events of POST /api/ai/chat when streamed (one JSON object per line). */
export type TurnProgressEvent =
  | { type: "started"; sessionId: string }
  | { type: "thinking" }
  | { type: "step_started"; step: ToolRecord }
  | { type: "step_finished"; step: ToolRecord }
  | { type: "action_proposed"; action: ActionProposal }
  /** the model's reasoning as it is generated, for step `step` (0-based: the next tool step or the answer) */
  | { type: "reasoning_delta"; step: number; text: string }
  /** GenUI: a block's skeleton, update or final snapshot (block_start / block_patch / block_end) */
  | BlockStreamEvent;

/** The live reasoning of one step; `round` goes up when the model starts the step over (retry, re-prompt). */
export type LiveStepReasoning = { text: string; round: number };

/**
 * The reply being worked on: steps so far (the last one may still be running), whether the model is
 * thinking, the changes it prepared so far, the reasoning received so far per step index and the
 * GenUI blocks streamed so far (skeletons while their step runs).
 */
export type LiveTurn = {
  steps: ToolRecord[];
  /** steps started and not finished yet: the last `openSteps` of `steps` (parallel reads run up to 3 at once) */
  openSteps: number;
  actions: ActionProposal[];
  reasoning: LiveStepReasoning[];
  blocks: BlockMap;
};

/** A decided approval, as posted back into the chat (later message with the same approvalId). */
export type ApprovalOutcomes = Map<string, ToolRecord>;
