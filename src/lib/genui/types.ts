/**
 * GenUI contract (GENUI-DESIGN.md §3) — client-safe types, constants and pure helpers shared by the
 * engine (server), the store, the interactions API, the dock renderer and every block component.
 * No server imports and no React here: the engine and the dock both import this file.
 *
 * Vocabulary: a *component* is an approved UI type in the registry (`listing-cards`), versioned; a
 * *block* is one instance of a component inside one assistant reply; a *presenter* turns one tool
 * result into a block's props on the server; a *view* is the React component that draws a block.
 * Props always come from a presenter (tool data), never from model tokens. Frozen at gate G0:
 * changes only through the lead (additive).
 */
import type { z } from "zod";
import type { ChatLanguage } from "@/lib/chat/chat-i18n";
import type { ActionProposal, ActorRole } from "@/lib/ai/assistants/types";
import type { ToolArgs, ToolResult } from "@/lib/ai/tools/executors/types";

// ---------------------------------------------------------------- ids and limits

/** Registry id of a component, kebab-case ("listing-cards"). The registry (registry.ts) is the list. */
export type ComponentId = string;
const COMPONENT_ID_PATTERN = /^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/;

export function isComponentId(value: unknown): value is ComponentId {
  return typeof value === "string" && value.length <= 40 && COMPONENT_ID_PATTERN.test(value);
}

/** Components the pipeline refers to by id (every other component is found through the registry). */
export const DATA_TABLE_COMPONENT: ComponentId = "data-table";
export const ACTION_CARD_COMPONENT: ComponentId = "action-card";

/** Pseudo-tool for model-only blocks without data (`follow-ups`, phase 3 `action-form`); the gate treats it as a no-op read. */
export const UI_SHOW_TOOL = "ui_show";

/** Block ids are generated at block_start ("blk_" + random) and stay the same through stream → DB. */
export const BLOCK_ID_PREFIX = "blk_";
/** Model-facing alias of a block, unique within its turn: "b1", "b2", … (used by `view.into`). */
const BLOCK_ALIAS_PATTERN = /^b[1-9]\d{0,2}$/;

export function isBlockId(value: unknown): value is string {
  return typeof value === "string" && value.startsWith(BLOCK_ID_PREFIX) && value.length > BLOCK_ID_PREFIX.length && value.length <= 64;
}

export function isBlockAlias(value: unknown): value is string {
  return typeof value === "string" && BLOCK_ALIAS_PATTERN.test(value);
}

/** The n-th block of a turn (1-based) → "b<n>". */
export function blockAlias(n: number): string {
  return `b${n}`;
}

export const GENUI_LIMITS = {
  /** default `limits.maxBytes` of a spec: props JSON size the presenter output is capped to */
  propsMaxBytes: 16 * 1024,
  /** hard cap of a stored props JSON (ChatBlock.props) */
  storedPropsMaxBytes: 32 * 1024,
  /** stored user state JSON (ChatBlock.state) */
  stateMaxBytes: 4 * 1024,
  /** `whenToUse` (one LLM-facing line) */
  whenToUseMaxChars: 160,
  /** `replay()` line per block for the model's history */
  replayMaxChars: 160,
  /** all "UI shown" / "UI events" text of one reply in the history replay */
  historyLineMaxChars: 300,
  /** `view.options.title` */
  optionTitleMaxChars: 60,
  /** blocks per reply */
  blocksPerReply: 12,
} as const;

/** Re-read interactions (load more, sort, chart period) are free and rate-limited (owner decision 5). */
export const BLOCK_RERUN_RATE_LIMIT = { max: 20, windowMs: 60_000 } as const;

/** Container widths of the block root (`@container`): narrow < 420 px ≤ regular < 600 px ≤ wide. */
export const GENUI_CONTAINER_WIDTHS = { regular: 420, wide: 600 } as const;
export type BlockSize = "narrow" | "regular" | "wide";

// ---------------------------------------------------------------- blocks

/**
 * Lifecycle of a block. Live: `loading` (tool step running, skeleton), `running` (a background run
 * owns it). Final: `ready`, `empty` (tool found nothing: fallback line or hidden), `done` (run
 * finished), `error` (tool refused / failed: the block is removed), `cancelled` (Stop; never stored).
 */
export type BlockStatus = "loading" | "ready" | "empty" | "running" | "done" | "error" | "cancelled";
export const BLOCK_STATUSES: readonly BlockStatus[] = ["loading", "ready", "empty", "running", "done", "error", "cancelled"];
export const LIVE_BLOCK_STATUSES: readonly BlockStatus[] = ["loading", "running"];

/** ChatBlock.status column (upper case, like the other status columns). */
export type StoredBlockStatus = Uppercase<BlockStatus>;

export function storedBlockStatus(status: BlockStatus): StoredBlockStatus {
  return status.toUpperCase() as StoredBlockStatus;
}

/** ChatBlock.status → BlockStatus; unknown values read as `error` (the renderer shows the fallback). */
export function parseBlockStatus(value: unknown): BlockStatus {
  const lower = typeof value === "string" ? value.toLowerCase() : "";
  return (BLOCK_STATUSES as readonly string[]).includes(lower) ? (lower as BlockStatus) : "error";
}

export function isLiveBlockStatus(status: BlockStatus): boolean {
  return LIVE_BLOCK_STATUSES.includes(status);
}

/**
 * Who may write a block's props (single-owner rule, §3.6). A turn owns the blocks of its tool steps
 * while it is live; a background run (`agent_run` runToken / `workflow_run` runId) owns its progress
 * block; an approval owns its `action-card` block (the card reads its live status itself).
 */
export type BlockOwner =
  | { kind: "turn"; step: number }
  | { kind: "run"; ref: string }
  | { kind: "action"; ref: string };

/** ChatBlock.ownerKind column. */
export type StoredOwnerKind = "TURN" | "RUN" | "ACTION";

/** The writer of a store update: the owner, or the user (state only, through the interactions API). */
export type BlockWriter =
  | { kind: "turn"; turnId: string }
  | { kind: "run"; ref: string }
  | { kind: "action"; ref: string }
  | { kind: "user"; userId: string };

/** The tool step a block was presented from (stored for reruns and audit; args secret-masked). */
export type BlockSource = { tool: string; step: number; args: ToolArgs };

/**
 * One block as the client sees it (stream events, session read, interactions API).
 * `rev` goes up on every change; the client keeps the highest `rev` per id.
 */
export type UiBlock<P = unknown, S = unknown> = {
  id: string;
  alias: string;
  component: ComponentId;
  /** props schema version the props were written with (the renderer runs `upgrade()` for older ones) */
  version: number;
  rev: number;
  /** order inside the reply */
  seq: number;
  status: BlockStatus;
  owner: BlockOwner;
  /** validated by the spec's props schema (partial while `loading`) */
  props: P;
  /** persisted user state (selected tab, sort, submitted approval id …) */
  state?: S | null;
  /** plain text of the block: copy, history, error boundary, unknown component or version */
  fallback: string;
  /** an earlier reply's block this one updates (that block shows "Updated below") */
  supersedes?: string | null;
  /** rebuilt from an old reply's meta.tools (legacy adapter): read-only, never stored */
  legacy?: true;
  /** ISO time of the last stored change (absent on live stream events) */
  updatedAt?: string;
};

/** A ChatBlock row as the server reads it (store.ts parses the JSON columns into this). */
export type StoredBlock<P = unknown, S = unknown> = UiBlock<P, S> & {
  sessionId: string;
  /** the stored reply; null only while the turn runs */
  messageId: string | null;
  /** the user message that started the turn */
  turnId: string;
  source: BlockSource | null;
  createdAt: string;
  updatedAt: string;
};

/** ChatMessage meta.ui of a reply with blocks (order + marker; replies without it use the legacy adapter). */
export type ReplyUiMeta = { v: 1; blocks: string[] };

/** Engine checks added to ChatTurnCheck: an invalid `view` fell back to the default; a `view.into` merge happened. */
export type GenUiCheck = "ui_fallback" | "ui_merge";

// ---------------------------------------------------------------- stream events (NDJSON, §3.4)

/** Tool step started and the tool has a component → skeleton at once (props may be partial, rev 0). */
export type BlockStartEvent = { type: "block_start"; block: UiBlock };
/** Intermediate update of the same block (merge `into`, run progress). Only the listed fields change. */
export type BlockPatchEvent = { type: "block_patch"; id: string; rev: number; set: BlockPatch };
/** Final snapshot, idempotent: replaces what the client has for this id when `rev` is newer. */
export type BlockEndEvent = { type: "block_end"; block: UiBlock };

export type BlockPatch = { props?: unknown; status?: BlockStatus; state?: unknown; fallback?: string };

/**
 * Block events of POST /api/ai/chat (added to ChatTurnEvent / TurnProgressEvent). Wire order:
 * step_started → block_start → step_finished → block_end; a merge `into` gives a block_patch of the
 * earlier block. The final `message` event carries `blocks: UiBlock[]` (the reply's blocks, in seq order).
 */
export type BlockStreamEvent = BlockStartEvent | BlockPatchEvent | BlockEndEvent;
export const BLOCK_EVENT_TYPES: readonly BlockStreamEvent["type"][] = ["block_start", "block_patch", "block_end"];

export function isBlockStreamEvent(event: { type: string }): event is BlockStreamEvent {
  return (BLOCK_EVENT_TYPES as readonly string[]).includes(event.type);
}

/** Highest rev wins; an event whose rev is ≤ what the client has is ignored (idempotent after reload / poll). */
export function isNewerRev(current: { rev: number } | undefined, incomingRev: number): boolean {
  return current === undefined || incomingRev > current.rev;
}

/**
 * Applies one block event to the client's copy of that block. Returns the block to keep
 * (unchanged when the event is stale; undefined for a patch of a block the client never saw).
 */
export function applyBlockEvent(current: UiBlock | undefined, event: BlockStreamEvent): UiBlock | undefined {
  if (event.type !== "block_patch") return isNewerRev(current, event.block.rev) ? event.block : current;
  if (!current || !isNewerRev(current, event.rev)) return current;
  const { props, status, state, fallback } = event.set;
  return {
    ...current,
    rev: event.rev,
    ...(props !== undefined ? { props } : {}),
    ...(status !== undefined ? { status } : {}),
    ...(state !== undefined ? { state } : {}),
    ...(fallback !== undefined ? { fallback } : {}),
  };
}

// ---------------------------------------------------------------- model protocol (§3.1)

/**
 * Optional `view` key of a tool call: {"thought","tool","args","view"?}. `component` must list the
 * tool in its sources and allow the actor role; `options` is presentation only (validated by the
 * spec's options schema and may only reference values in that step's result); `into` merges into an
 * earlier block of this turn with the same component (alias "b1"). "none" = show nothing for this step.
 * An invalid view never fails the step: the default component is used (`ui_fallback`).
 */
export type ViewRequest = { component: ComponentId; options?: Record<string, unknown>; into?: string } | "none";
export const VIEW_NONE = "none";

/** Args of the `ui_show` pseudo-tool: a model-only component; its text goes in `options` and the presenter makes the props. */
/**
 * `ui_show` arguments — exactly one of:
 * - `component` (+ `options`): show a component for data already in this turn;
 * - `block`: re-show a block of the previous reply (its alias from the history "UI shown" line) as a
 *   NEW block of this turn with `supersedes` = that block's id (later turns never edit old blocks).
 */
export type UiShowArgs = { component?: ComponentId; block?: string; options?: Record<string, unknown> };

// ---------------------------------------------------------------- presenters (§3.5)

/** The parts of a tool result a presenter may read (never `secrets`; `summary` only for fallbacks). */
export type PresentableResult = Pick<ToolResult, "summary" | "data" | "table" | "images" | "link" | "running">;

/** Input of a presenter: one gate decision of one tool step. */
export type PresentInput = {
  tool: string;
  /** the step's tool args (secret-masked) */
  args: ToolArgs;
  outcome: "EXECUTED" | "PROPOSED" | "PENDING_APPROVAL";
  /** EXECUTED */
  result?: PresentableResult;
  /** PROPOSED / PENDING_APPROVAL: the confirmation card (owner = the approval) */
  action?: ActionProposal;
  /** the assistant's actor role */
  role: ActorRole;
  language: ChatLanguage;
  /** slugs of the found listings the answer names (known when the answer is written) */
  mentionedListings?: string[];
};

/** `null` = this result cannot be shown by the component (malformed / not applicable → data-table or no block). */
export type PresentResult<P> = { props: P; empty?: boolean } | null;

/** A tool a component can present (its "data source"). */
export type ComponentSource<P, O> = {
  tool: string;
  /** the component shown automatically for this tool (one default per tool and role) */
  default?: boolean;
  /** narrower than the spec's roles for this tool (e.g. `my_listings`: AGENT) */
  roles?: readonly ActorRole[];
  /** skeleton props from the call's args while the tool runs ({ expected: 8 }) */
  skeleton?(args: ToolArgs, options: O): Record<string, unknown>;
  /** false when the options reference values that are not in this result (highlight ids, rate…) → `ui_fallback` */
  checkOptions?(input: PresentInput, options: O): boolean;
  present(input: PresentInput, options: O): PresentResult<P>;
};

// ---------------------------------------------------------------- actions (§3.3, §3.7)

/**
 * What a block can emit. Client-side: `navigate` (site link), `site` (the site's own user action,
 * same API as the website card), `prompt` (a normal, charged chat message with block context).
 * Server-side through POST /api/ai/chat/blocks/[id]/events: `state` (when `persist`), `rerun`
 * (read tool re-run without the AI, through the gate, free and rate-limited) and `propose` (write
 * tool → gate → the usual confirmation card).
 */
export type BlockAction =
  | { kind: "navigate" }
  | { kind: "site"; api: string }
  | { kind: "prompt"; template: Record<ChatLanguage, string> }
  | { kind: "rerun"; tool: string; allowArgs: readonly string[] }
  | { kind: "propose"; tool: string }
  | { kind: "state"; persist: boolean };

export type BlockActionKind = BlockAction["kind"];
export const SERVER_BLOCK_ACTION_KINDS: readonly BlockActionKind[] = ["state", "rerun", "propose"];

// ---------------------------------------------------------------- component spec (§3.2)

/** Props schema: an object schema (`.partial()` validates the skeleton props while loading). */
export type PropsSchema<P> = z.ZodType<P> & { partial(): z.ZodType<Partial<P>> };

/** Documented layout per container width; implemented in the view with container queries (§3.9). */
export type ResponsiveVariants = Record<BlockSize, string>;

export type BlockLimits = {
  /** most items (cards, rows, series points) the presenter keeps */
  maxItems?: number;
  /** props JSON size cap (default GENUI_LIMITS.propsMaxBytes) */
  maxBytes: number;
};

/**
 * One approved component. Spec files are pure TypeScript (zod only, no "use client", no DB) so the
 * engine and the dock both import them. Functions are declared as methods so specs of any
 * props type fit the registry list (AnyComponentSpec).
 */
export type ComponentSpec<P = unknown, O = Record<string, never>, S = Record<string, never>> = {
  id: ComponentId;
  /** props schema major version; a breaking change → new version + `upgrade()` */
  version: number;
  title: Record<ChatLanguage, string>;
  /** ONE line for the model's prompt section and the docs (≤ GENUI_LIMITS.whenToUseMaxChars) */
  whenToUse: string;
  /** what the view receives — always filled by a presenter, never by the model */
  props: PropsSchema<P>;
  /** what the model may set in `view.options` (presentation only) */
  options?: z.ZodType<O>;
  /** persisted user state (≤ GENUI_LIMITS.stateMaxBytes) */
  state?: z.ZodType<S>;
  /** actor roles that may get this component (an extra guard; the tools still scope the data) */
  roles: readonly ActorRole[];
  sources: readonly ComponentSource<P, O>[];
  /** keyed by action name ("save", "loadMore", "cancelRow") */
  actions: Record<string, BlockAction>;
  variants: ResponsiveVariants;
  limits: BlockLimits;
  /** plain text of the props in the reader's language (copy, history, errors, old clients); never empty */
  fallback(props: P, lang: ChatLanguage): string;
  /** ≤ 160 chars for the model's history ("b1 listing-cards (8 listings, KLCC, sorted price ↑)") */
  replay(props: P, state?: S | null): string;
  /** merge a later step's props into this block (`view.into`: add a series or rows) */
  merge?(current: P, incoming: P): P;
  /**
   * A later step of the same turn shown by DEFAULT with this component joins the turn's latest
   * finished block of it (via `merge`) instead of making a new block — charts: one chart, several
   * series. A model-requested view without `into` still makes its own block. Requires `merge`.
   * Never for lists whose separate queries must stay apart (listing-cards).
   */
  autoMerge?: boolean;
  /** read a block stored with an older version; null → the renderer shows its fallback */
  upgrade?(old: unknown, fromVersion: number): P | null;
};

/** A spec of any props / options / state type (registry entries). */
export type AnyComponentSpec = ComponentSpec<any, any, any>;

/** Typed spec helper: `export const listingCardsSpec = defineComponent({...})`. */
export function defineComponent<P, O = Record<string, never>, S = Record<string, never>>(spec: ComponentSpec<P, O, S>): ComponentSpec<P, O, S> {
  return spec;
}

// ---------------------------------------------------------------- views (client contract, implemented in src/components/genui)

/** Result of a block action started from a view (server kinds return the updated block). */
export type BlockActionOutcome =
  | { ok: true; block?: UiBlock; created?: UiBlock[]; action?: ActionProposal }
  | { ok: false; code: BlockEventErrorCode; error: string; block?: UiBlock };

/** Props of every block view (`View` export of blocks/<id>/view.tsx). */
export type BlockViewProps<P = unknown, S = unknown> = {
  block: UiBlock<P, S>;
  /** upgraded, validated props */
  props: P;
  state: S | null;
  lang: ChatLanguage;
  /** the viewer's actor role on this assistant */
  role: ActorRole;
  /** shown in the Expand dialog / drawer (the "wide" layout) */
  expanded: boolean;
  /** legacy block, or the reply's turn is still running: no server actions */
  readOnly: boolean;
  /** runs an action of the spec by name; `payload` per kind: state patch, rerun args, propose args, prompt / navigate context */
  onAction(action: string, payload?: Record<string, unknown>): Promise<BlockActionOutcome>;
};

/** Props of every block skeleton (`Skeleton` export): the partial props of `block_start` ({ expected: 8 }). */
export type BlockSkeletonProps<P = unknown> = { props: Partial<P>; lang: ChatLanguage };

// ---------------------------------------------------------------- interactions API (§3.7)

/**
 * POST /api/ai/chat/blocks/[id]/events. `action` is a key of the spec's `actions` with a server kind.
 * `payload`: state → the state patch; rerun → args, only the action's `allowArgs`; propose → the
 * write tool's args (form values / row id). `baseRev` = the rev the client last saw.
 */
export type BlockEventRequest = { action: string; payload?: Record<string, unknown>; baseRev: number };

/** 200: the updated block; `created` = new blocks of the same reply (propose → `action-card`), `action` = the card. */
export type BlockEventResponse = { block: UiBlock; created?: UiBlock[]; action?: ActionProposal };

/**
 * Error body `{ error, code, block? }`: 400 invalid_action / invalid_payload, 403 forbidden (not the
 * session's user, role or tool not allowed, legacy block), 404 not_found, 409 conflict (with the
 * current block), 422 tool_error (gate refused / preflight failed: `error` is the reason to show in
 * the form), 429 rate_limited.
 */
export type BlockEventErrorCode = "invalid_action" | "invalid_payload" | "forbidden" | "not_found" | "conflict" | "tool_error" | "rate_limited";
export type BlockEventError = { error: string; code: BlockEventErrorCode; block?: UiBlock };

/** GET /api/ai/chat/blocks/[id] */
export type BlockReadResponse = { block: UiBlock };

/**
 * Added to GET /api/ai/chat/sessions/[id]: every block of the session's messages; with
 * `?blocksSince=<iso>` only the blocks changed since then. `blocksAt` = server time of this read
 * (the next `blocksSince`).
 */
export type SessionBlocksPayload = { blocks: UiBlock[]; blocksAt: string };
export const BLOCKS_SINCE_PARAM = "blocksSince";

/**
 * Optional `context` of POST /api/ai/chat for a `prompt` action. The server checks that the block
 * belongs to this session and user and adds a platform note for the model
 * ([Platform: the user pressed "Compare these" on b1 — listings: slug-a, slug-b]).
 */
export type BlockTurnContext = { blockId: string; action: string; payload?: Record<string, unknown> };

/** Wildcard source tool: a ComponentSpec source with this tool applies to every tool (data-table, action-card). */
export const ANY_TOOL = "*";
