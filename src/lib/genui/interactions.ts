/**
 * [INPUT]: depends on the policy kernel, tool gate, catalog, block store and GenUI registry
 * [OUTPUT]: exports handleBlockEvent(), resolveBlockContext() and interaction result contracts
 * [POS]: server boundary for block state, rerun, propose and prompt events; resolves a fresh policy snapshot per event and passes it to the gate
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 *
 * GenUI block interactions (GENUI-DESIGN.md §3.7, §3.8) — server only, behind
 * GET /api/ai/chat/blocks/[id] and POST /api/ai/chat/blocks/[id]/events.
 *
 * - Only the user of the block's chat, on an assistant they may use (re-checked on every event, with
 *   the CURRENT profile: enabled tools, role, on/off), and only components their role may get.
 * - `state`: a persisted state patch, merged and checked against the spec's state schema.
 * - `rerun`: the action's read tool through the gate on the block's stored args + the whitelisted
 *   `allowArgs` → presenter → new props. No AI, no credits; 20 per minute per user.
 * - `propose`: the action's write tool through the gate, always as a card (a form only prepares a
 *   change, owner decision 4; an administrator's change that needs approval comes as Approve / Deny
 *   at once) → an action-card block added to the same reply; the block's state remembers the
 *   approval (`submitted`).
 * - `prompt` is a normal chat turn: `resolveBlockContext` checks its `context` and writes the
 *   platform note for the model.
 * Every write is conditional on the client's `baseRev` (409 with the current block on a conflict).
 */
import { db } from "@/lib/core/db";
import { runToolViaGate, type GateDecision, type GateInput } from "@/lib/ai/tools/gate";
import { toolByName } from "@/lib/ai/tools/catalog";
import { maskSecrets, secretArgValues, type ToolArgs } from "@/lib/ai/tools/executors/types";
import type { ChatAccount } from "@/lib/ai/chat-assistant";
import { parseAssistantKey, type ActionProposal } from "@/lib/ai/assistants/types";
import { resolvePolicy } from "@/lib/ai/policy";
import type { ChatLanguage } from "@/lib/chat/chat-i18n";
import { componentAllowedFor } from "@/lib/genui/registry";
import { REGISTRY_SPECS, defaultOptions, jsonBytes, mergeProps, present, type SpecIndex } from "@/lib/genui/present";
import { addReplyBlock, getBlock, toUiBlock, updateBlock, type BlockChange, type BlockUpdateResult } from "@/lib/genui/store";
import {
  BLOCK_RERUN_RATE_LIMIT,
  GENUI_LIMITS,
  SERVER_BLOCK_ACTION_KINDS,
  type AnyComponentSpec,
  type BlockAction,
  type BlockEventError,
  type BlockEventErrorCode,
  type BlockEventRequest,
  type BlockEventResponse,
  type BlockWriter,
  type PresentInput,
  type StoredBlock,
  type UiBlock,
} from "@/lib/genui/types";

/** Reserved rerun payload key: merge the new page into the current props (load more). */
export const RERUN_APPEND_KEY = "append";
/** Longest payload of a block event (JSON). */
const PAYLOAD_MAX_BYTES = 4 * 1024;
/** Longest payload text in a platform note. */
const NOTE_PAYLOAD_MAX_CHARS = 300;

type ErrorStatus = 400 | 403 | 404 | 409 | 422 | 429;
export type InteractionOutcome = { status: 200; body: BlockEventResponse } | { status: ErrorStatus; body: BlockEventError };

/** Replaceable collaborators (tests pass stubs). */
export type InteractionDeps = { runTool?: (input: GateInput) => Promise<GateDecision>; specs?: SpecIndex; allowRerun?: (userId: string) => boolean };

const ERROR_STATUS: Record<BlockEventErrorCode, ErrorStatus> = {
  invalid_action: 400,
  invalid_payload: 400,
  forbidden: 403,
  not_found: 404,
  conflict: 409,
  tool_error: 422,
  rate_limited: 429,
};

function failure(code: BlockEventErrorCode, error: string, block?: StoredBlock): InteractionOutcome {
  return { status: ERROR_STATUS[code], body: { error, code, ...(block ? { block: toUiBlock(block) } : {}) } };
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

// ---------------------------------------------------------------- pure helpers

/** The request body of POST …/events, or null when it is malformed. */
export function parseBlockEvent(body: unknown): BlockEventRequest | null {
  if (!isPlainObject(body)) return null;
  const { action, payload, baseRev } = body;
  if (typeof action !== "string" || !action.trim() || action.length > 60) return null;
  if (typeof baseRev !== "number" || !Number.isInteger(baseRev) || baseRev < 0) return null;
  if (payload !== undefined && (!isPlainObject(payload) || jsonBytes(payload) > PAYLOAD_MAX_BYTES)) return null;
  return { action, baseRev, ...(payload ? { payload } : {}) };
}

/** Rerun args: the stored args with the payload's whitelisted changes; null when the payload sets anything else. */
export function rerunArgs(stored: ToolArgs, payload: Record<string, unknown> | undefined, allowArgs: readonly string[]): { args: ToolArgs; append: boolean } | null {
  const { [RERUN_APPEND_KEY]: append, ...changes } = payload ?? {};
  if (append !== undefined && typeof append !== "boolean") return null;
  if (Object.keys(changes).some((key) => !allowArgs.includes(key))) return null;
  return { args: { ...stored, ...changes }, append: append === true };
}

/** A fixed-window limiter per key (rerun: 20 per 60 s per user). */
export function createRateLimiter(limit: { max: number; windowMs: number } = BLOCK_RERUN_RATE_LIMIT, now: () => number = Date.now): (key: string) => boolean {
  const hits = new Map<string, number[]>();
  return (key) => {
    const t = now();
    const recent = (hits.get(key) ?? []).filter((at) => t - at < limit.windowMs);
    if (recent.length >= limit.max) {
      hits.set(key, recent);
      return false;
    }
    hits.set(key, [...recent, t]);
    return true;
  };
}

/**
 * The view options a block was shown with, as far as its props keep them (a chart's `metric`, a
 * `title`): a rerun (another period, sort or page) keeps the presentation the model chose.
 */
export function optionsKeptIn(spec: AnyComponentSpec, props: unknown): unknown {
  const shape = (spec.options as { shape?: Record<string, unknown> } | undefined)?.shape;
  if (!shape || !isPlainObject(props)) return defaultOptions(spec);
  const kept = Object.fromEntries(Object.keys(shape).filter((key) => props[key] !== undefined).map((key) => [key, props[key]]));
  const parsed = spec.options?.safeParse(kept);
  return parsed?.success ? parsed.data : defaultOptions(spec);
}

/** Every string / number inside a value (the props' own values). */
function valuesIn(value: unknown, out = new Set<string>()): Set<string> {
  if (typeof value === "string" || typeof value === "number") out.add(String(value));
  else if (Array.isArray(value)) value.forEach((item) => valuesIn(item, out));
  else if (isPlainObject(value)) Object.values(value).forEach((item) => valuesIn(item, out));
  return out;
}

/**
 * The platform note of a `prompt` action for the model. Only payload values that occur in the
 * block's props are kept (slugs of its items, a rate it shows), so a forged payload cannot put free
 * text into a "Platform" line.
 */
export function contextNote(block: Pick<UiBlock, "alias" | "component" | "props" | "state">, spec: AnyComponentSpec, action: string, payload: Record<string, unknown> | undefined): string {
  const known = valuesIn(block.props);
  const kept = Object.entries(payload ?? {}).flatMap(([key, value]) => {
    const items = (Array.isArray(value) ? value : [value]).filter((item) => (typeof item === "string" || typeof item === "number") && known.has(String(item)));
    return items.length > 0 && /^[A-Za-z][\w-]{0,40}$/.test(key) ? [`${key}: ${items.map(String).join(", ")}`] : [];
  });
  let replay = "";
  try {
    replay = spec.replay(block.props, block.state ?? null).slice(0, GENUI_LIMITS.replayMaxChars);
  } catch { /* no description */ }
  const details = kept.join("; ").slice(0, NOTE_PAYLOAD_MAX_CHARS);
  return `[Platform: the user pressed "${action}" on ${block.alias} ${block.component}${replay ? ` (${replay})` : ""}${details ? ` — ${details}` : ""}]`;
}

// ---------------------------------------------------------------- access

/** The block, when it belongs to a chat of this user (legacy and unknown ids → null). */
export async function readOwnBlock(userId: string, id: string): Promise<StoredBlock | null> {
  const block = await getBlock(id);
  if (!block) return null;
  const session = await db.chatSession.findUnique({ where: { id: block.sessionId }, select: { userId: true } });
  return session?.userId === userId ? block : null;
}

function ownerWriter(block: StoredBlock): BlockWriter {
  return block.owner.kind === "turn" ? { kind: "turn", turnId: block.turnId } : block.owner;
}

function updateOutcome(result: BlockUpdateResult, extra: Omit<BlockEventResponse, "block"> = {}): InteractionOutcome {
  if (result.ok) return { status: 200, body: { block: toUiBlock(result.block), ...extra } };
  if (result.reason === "conflict") return failure("conflict", "This part changed meanwhile. It now shows the latest version.", result.block);
  if (result.reason === "too_large") return failure("invalid_payload", "That is too much to keep here.", result.block);
  if (result.reason === "forbidden") return failure("forbidden", "You cannot change this part.");
  return failure("not_found", "Not found");
}

type EventContext = {
  account: ChatAccount;
  block: StoredBlock;
  spec: AnyComponentSpec;
  request: BlockEventRequest;
  role: GateInput["ctx"]["role"];
  gate: Omit<GateInput, "toolName" | "args" | "confirmChanges"> & { confirmChanges: GateInput["confirmChanges"] };
  language: ChatLanguage;
  deps: Required<InteractionDeps>;
};

const rerunLimiter = createRateLimiter();

/** One block event of the signed-in account (POST /api/ai/chat/blocks/[id]/events). */
export async function handleBlockEvent(account: ChatAccount, id: string, body: unknown, deps: InteractionDeps = {}): Promise<InteractionOutcome> {
  const request = parseBlockEvent(body);
  if (!request) return failure("invalid_payload", "Invalid request: { action, payload?, baseRev } expected.");
  const block = await getBlock(id);
  const session = block ? await db.chatSession.findUnique({ where: { id: block.sessionId }, select: { userId: true, assistant: true, language: true } }) : null;
  if (!block || !session || session.userId !== account.id) return failure("not_found", "Not found");
  const assistant = parseAssistantKey(session.assistant);
  if (!assistant) return failure("not_found", "Not found");
  // fresh policy snapshot: account status, assistant access/enabled profile, actor role, enabled tools
  const resolved = await resolvePolicy(account.id, assistant);
  if (!resolved.ok) return failure("forbidden", resolved.message);
  const policy = resolved.policy;
  const role = policy.actorRole;
  const specs = deps.specs ?? REGISTRY_SPECS;
  const spec = specs.byId(block.component);
  if (!spec) return failure("invalid_action", "This part has no actions.");
  if (!componentAllowedFor(spec, role)) return failure("forbidden", "This part is not available on this assistant.");
  const action = spec.actions[request.action];
  if (!action || !SERVER_BLOCK_ACTION_KINDS.includes(action.kind)) return failure("invalid_action", `"${request.action}" is not a server action of ${spec.id}.`);
  const context: EventContext = {
    account,
    block,
    spec,
    request,
    role,
    gate: { ctx: { userId: account.id, userName: account.name || account.email, role }, sessionId: block.sessionId, assistant, allowedTools: policy.enabledToolNames, confirmChanges: policy.profile.confirmChanges },
    language: session.language === "zh" || session.language === "ms" ? session.language : "en",
    deps: { runTool: deps.runTool ?? runToolViaGate, specs, allowRerun: deps.allowRerun ?? rerunLimiter },
  };
  if (action.kind === "state") return stateEvent(context, action);
  if (action.kind === "rerun") return rerunEvent(context, action);
  if (action.kind === "propose") return proposeEvent(context, action);
  return failure("invalid_action", "Not a server action.");
}

async function stateEvent({ account, block, spec, request }: EventContext, action: Extract<BlockAction, { kind: "state" }>): Promise<InteractionOutcome> {
  if (!action.persist || !spec.state) return failure("invalid_action", "This setting is not saved.");
  const patch = request.payload ?? {};
  const current = isPlainObject(block.state) ? block.state : {};
  if (!spec.state.safeParse({ ...current, ...patch }).success) return failure("invalid_payload", "Invalid value.");
  return updateOutcome(await updateBlock(block.id, request.baseRev, { state: patch }, { kind: "user", userId: account.id }));
}

/** The gate's refusal or failure as an event error. */
function gateFailure(decision: GateDecision): InteractionOutcome | null {
  if (decision.outcome === "FORBIDDEN") return failure("forbidden", decision.reason);
  if (decision.outcome === "ERROR") return failure("tool_error", decision.reason);
  return null;
}

async function rerunEvent(context: EventContext, action: Extract<BlockAction, { kind: "rerun" }>): Promise<InteractionOutcome> {
  const { account, block, spec, request, deps } = context;
  if (toolByName(action.tool)?.effect !== "read") return failure("invalid_action", "Only look-ups can be repeated here.");
  const stored = block.source?.tool === action.tool ? block.source.args : {};
  const next = rerunArgs(stored, request.payload, action.allowArgs);
  if (!next) return failure("invalid_payload", `Only ${action.allowArgs.join(", ") || "no"} may change.`);
  if (!deps.allowRerun(account.id)) return failure("rate_limited", "Too many requests — please wait a moment.");
  const decision = await deps.runTool({ ...context.gate, toolName: action.tool, args: next.args });
  const refused = gateFailure(decision);
  if (refused) return refused;
  if (decision.outcome !== "EXECUTED") return failure("tool_error", "That look-up could not run here.");
  const { result } = decision;
  const input: PresentInput = {
    tool: action.tool,
    args: next.args,
    outcome: "EXECUTED",
    result: { summary: result.summary, data: result.data, table: result.table, images: result.images, link: result.link, running: result.running },
    role: context.role,
    language: context.language,
  };
  const shown = present(input, { kind: "component", spec, options: optionsKeptIn(spec, block.props), requested: false }, result.secrets ?? [], deps.specs);
  if (!shown || shown.spec.id !== spec.id) return failure("tool_error", "Nothing to show for that.");
  const merged = next.append && shown.status === "ready" ? mergeProps(spec, block.props, shown.props, context.language) : null;
  const change: BlockChange = {
    props: merged?.props ?? shown.props,
    fallback: merged?.fallback ?? shown.fallback,
    status: merged ? "ready" : shown.status,
    version: spec.version,
    source: { tool: action.tool, step: block.source?.step ?? 0, args: next.args },
  };
  return updateOutcome(await updateBlock(block.id, request.baseRev, change, ownerWriter(block)));
}

async function proposeEvent(context: EventContext, action: Extract<BlockAction, { kind: "propose" }>): Promise<InteractionOutcome> {
  const { account, block, request, deps } = context;
  const tool = toolByName(action.tool);
  if (tool?.effect !== "write") return failure("invalid_action", "Only changes can be prepared here.");
  const args = request.payload ?? {};
  // a form only prepares a change: always a card, whatever the assistant's setting. An administrator
  // is the approver of a change that needs approval: their card has Approve / Deny at once (one
  // decision instead of "Submit for approval" + Approve); members and agents submit as before
  const review: Pick<GateInput, "confirmChanges" | "reviewAllowedWrites"> = context.role === "ADMIN" ? { confirmChanges: "when_required", reviewAllowedWrites: true } : { confirmChanges: "always" };
  const decision = await deps.runTool({ ...context.gate, toolName: action.tool, args, ...review });
  const refused = gateFailure(decision);
  if (refused) return refused;
  if (decision.outcome !== "PROPOSED" && decision.outcome !== "PENDING_APPROVAL") return failure("tool_error", "That change could not be prepared for review.");
  const proposal: ActionProposal = decision.proposal;
  const maskedArgs = maskSecrets(args, secretArgValues(args, tool.secretArgs));
  const created = await cardBlock(context, proposal, maskedArgs);
  const updated = await updateBlock(block.id, request.baseRev, { state: { submitted: proposal.approvalId } }, { kind: "user", userId: account.id });
  const extra = { created: created ? [toUiBlock(created)] : [], action: proposal };
  // the card exists either way: a state conflict still returns it with the current block
  return updated.ok || !updated.block ? updateOutcome(updated, extra) : { status: 200, body: { block: toUiBlock(updated.block), ...extra } };
}

/** The action-card block of a prepared change in the same reply (reused when this approval already has one in the chat). */
async function cardBlock(context: EventContext, proposal: ActionProposal, args: ToolArgs): Promise<StoredBlock | null> {
  const { block, deps } = context;
  const existing = await db.chatBlock.findFirst({ where: { sessionId: block.sessionId, ownerKind: "ACTION", ownerRef: proposal.approvalId }, select: { id: true } });
  if (existing) return getBlock(existing.id);
  const input: PresentInput = { tool: proposal.tool, args, outcome: proposal.state === "PENDING" ? "PENDING_APPROVAL" : "PROPOSED", action: proposal, role: context.role, language: context.language };
  const card = present(input, { kind: "default" }, [], deps.specs);
  if (!card) return null;
  return addReplyBlock(block, {
    component: card.spec.id,
    version: card.spec.version,
    status: card.status,
    owner: { kind: "action", ref: proposal.approvalId },
    props: card.props,
    fallback: card.fallback,
    source: { tool: proposal.tool, step: block.source?.step ?? 0, args },
  });
}

// ---------------------------------------------------------------- prompt context (POST /api/ai/chat)

/**
 * Checks the `context` of a chat message sent by a block's `prompt` action and returns the platform
 * note for the model: the block must belong to this session of this user and the action must be a
 * `prompt` action of its component.
 */
export async function resolveBlockContext(input: { userId: string; sessionId: string; context: unknown }, specs: SpecIndex = REGISTRY_SPECS): Promise<{ ok: true; note: string } | { ok: false; status: 400 | 403 | 404; error: string }> {
  const raw = input.context;
  if (!isPlainObject(raw) || typeof raw.blockId !== "string" || typeof raw.action !== "string" || (raw.payload !== undefined && !isPlainObject(raw.payload))) {
    return { ok: false, status: 400, error: "Invalid context: { blockId, action, payload? } expected." };
  }
  const block = await readOwnBlock(input.userId, raw.blockId);
  if (!block || block.sessionId !== input.sessionId) return { ok: false, status: 404, error: "Not found" };
  const spec = specs.byId(block.component);
  if (spec?.actions[raw.action]?.kind !== "prompt") return { ok: false, status: 400, error: `"${raw.action.slice(0, 60)}" is not a question this part can ask.` };
  return { ok: true, note: contextNote(block, spec, raw.action, raw.payload as Record<string, unknown> | undefined) };
}
