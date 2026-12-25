/**
 * [INPUT]: depends on policy kernel, AI limits/consent, memory retrieval/feedback services plus resolveMemoryCaller, chat-summary replay, attachment validation, prompt screening and chat engine
 * [OUTPUT]: exports prepareChatTurn(), completeChatTurn(), ChatTurnRequest, PreparedTurn and TurnOutcome; PreparedTurn carries post-turn memory/summary eligibility flags, the reply body reports memoryPending, and assistant reply metadata stores contextMeta/knowledge plus retrieval failure flags
 * [POS]: request-to-prepared-turn boundary for POST /api/ai/chat; validates structured attachments, resolves fresh policy, enforces consent, loads query-aware memory and rolling summary, stores screened user messages, and stores safe reply memory ids/layer/source metadata (never values) for the dock chip
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 *
 * prepareChatTurn: assistant + policy → consent → quota → session → history → model/billing → store message → retrieve memory/summary.
 * completeChatTurn: run engine → charge credits → store reply, usage columns and blocks → bump memory usage and retrieval audit; never throws.
 */
import { db } from "@/lib/core/db";
import { ChatTurnError, runChatTurn, type ChatLanguage, type ChatTurnDeps, type ChatTurnEvent, type RunChatTurnInput } from "@/lib/ai/chat-engine";
import { historyActionIds, latestReplyWithBlocks, type ActionStates, type StoredChatMessage } from "@/lib/ai/chat-history";
import { clientBlock } from "@/lib/ai/chat-blocks";
import { replyUiMeta } from "@/lib/genui/present";
import { blocksForMessages, saveTurnBlocks } from "@/lib/genui/store";
import { resolveBlockContext } from "@/lib/genui/interactions";
import type { BlockTurnContext } from "@/lib/genui/types";
import { actorRoleOf, requestedAssistant, type ChatAccount } from "@/lib/ai/chat-assistant";
import { resolvePolicy } from "@/lib/ai/policy";
import { recordUsageCredits } from "@/lib/ai/runtime";
import { maskSecrets } from "@/lib/ai/tools/executors";
import { chatBilling } from "@/lib/ai/assistants/billing";
import { ModelChoiceError, preferredModelOf, resolveModel } from "@/lib/ai/assistants/models";
import { expireStaleProposals } from "@/lib/ai/assistants/actions";
import { ACTION_STATES, type ActionState, type AssistantBilling, type AssistantKey, type AssistantProfile, type ChatUsage, type ModelSelection, type ModelTier, type SessionUsage } from "@/lib/ai/assistants/types";
import { chargeChatTokens, dailyFreeAllowance, ensureWelcomeGrant, nextFreeReset, type DailyFreeAllowance } from "@/lib/payments/credits";
import { classifyAiFailure, recordAiFailure, resolveAiIncident } from "@/lib/ai/ai-incident";
import { chatSendWait } from "@/lib/ai/chat-throttle";
import { trackRunningTurn } from "@/lib/ai/chat-stop";
import { CHAT_MESSAGE_MAX_LENGTH } from "@/lib/chat/chat-i18n";
import { parseObj } from "@/lib/core/format";
import { fail as validationFailure, recordComponentStatus } from "@/lib/core/validation";
import { checkAiReadiness } from "@/lib/ai/runtime-config";
import { chatReplyMemoryMeta, loadChatMemoryForPrompt, resolveChatMemoryScopes } from "@/lib/ai/chat-memory-context";
import { parseAttachments } from "@/lib/ai/chat-attachments";
import { hasDurableMemorySignal, recordMemoryRetrieval, recordMemoryUsage, resolveMemoryCaller, type RetrievedMemory } from "@/features/memory";
import { loadChatSummaryPromptState } from "@/features/chat-summary";
import { summaryMayBeDueAfterTurn } from "@/features/chat-summary/cadence";
import { hasActiveConsent } from "@/features/consent";
import { completeTurnReservation, releaseTurnReservation, reserveTurn, resolveLimits, type AssistantKeyForLimits } from "@/features/ai-limits";

/** Stored messages the engine sees (chat-history.ts replays the latest 14 of them). */
const HISTORY_LOAD = 20;
export const GENERIC_FAILURE = "Something went wrong while answering. Please try again.";
/** Body of POST /api/ai/chat. */
export type ChatTurnRequest = { sessionId?: unknown; message?: unknown; language?: unknown; assistant?: unknown; path?: unknown; model?: unknown; /** BlockTurnContext of a block's prompt action */ context?: unknown; /** structured text attachments [{ name, text }] */ attachments?: unknown };
/** HTTP status and JSON body of a turn — the plain JSON reply, or the last event of the stream. */
export type TurnOutcome = { status: number; body: Record<string, unknown> };
export type PreparedTurn = {
  input: Omit<RunChatTurnInput, "onProgress">;
  account: ChatAccount;
  key: AssistantKey;
  profile: AssistantProfile;
  selection: ModelSelection;
  billing: AssistantBilling;
  /** the paying user's daily free messages before this turn (null when the user does not pay) */
  allowance: DailyFreeAllowance | null;
  /** this reply is one of today's free messages: not charged, marked meta.usage.free */
  free: boolean;
  userMessageId: string;
  /** DB-backed quota reservation; closed after the turn */
  quotaReservationId: string;
  /** active memory facts placed in this turn's prompt; counters bump after a reply is stored */
  memoryUsage?: { items: RetrievedMemory[]; totalTokens: number };
  /** true when memory consent and the local signal gate allow post-turn consolidation */
  memoryPostTurn: boolean;
  /** true when the automatic summary cadence can be due after this reply */
  summaryPostTurn: boolean;
};

const fail = (status: number, body: Record<string, unknown>): { outcome: TurnOutcome } => ({ outcome: { status, body } });

function parseLanguage(value: unknown): ChatLanguage {
  return value === "zh" || value === "ms" ? value : "en";
}

function splitModelRef(ref: string): { provider: string; model: string } {
  const separator = ref.indexOf(":");
  return { provider: ref.slice(0, separator), model: ref.slice(separator + 1) };
}

/** The tier Auto used for the latest reply of the chat (a short follow-up stays on it). */
function previousAutoTier(history: StoredChatMessage[]): ModelTier | null {
  const latest = [...history].reverse().find((message) => message.role === "ASSISTANT" && !parseObj<{ failed?: boolean }>(message.meta, {}).failed);
  const tier = parseObj<{ usage?: { auto?: { tier?: unknown } } }>(latest?.meta, {}).usage?.auto?.tier;
  return tier === "fast" || tier === "strong" ? tier : null;
}

/** Current state of the history's cards (stale proposals expire first). */
async function historyActionStates(sessionId: string, history: StoredChatMessage[]): Promise<ActionStates> {
  const ids = historyActionIds(history);
  if (ids.length === 0) return {};
  await expireStaleProposals({ chatSessionId: sessionId, id: { in: ids } });
  const rows = await db.approval.findMany({ where: { id: { in: ids }, chatSessionId: sessionId }, select: { id: true, status: true } });
  return Object.fromEntries(rows.filter((row) => (ACTION_STATES as readonly string[]).includes(row.status)).map((row) => [row.id, row.status as ActionState]));
}

function creditsLineFor(billing: AssistantBilling, balanceSen: number, modelLabel: string, allowance: DailyFreeAllowance | null): string {
  if (!billing.creditsEnabled) return "Credit billing is disabled — usage is free.";
  if (!billing.charged) return "This user does not pay credits on this assistant.";
  if (allowance && allowance.freeMessagesLeft > 0) return `This message is free (one of ${allowance.dailyFreeMessages} free messages per day; ${allowance.freeMessagesLeft - 1} left today after it), later ones cost credits. Keep answers efficient; avoid unnecessary tool calls.`;
  return `The user pays for AI usage with credits: ${billing.senPer1k} sen per 1,000 tokens on ${modelLabel} (balance ${balanceSen} sen ≈ RM ${(balanceSen / 100).toFixed(2)}). Keep answers efficient; avoid unnecessary tool calls.`;
}
function recordAiRuntime(status: "ok" | "failing", message: string, code?: string): Promise<void> {
  return recordComponentStatus({ id: "ai:runtime", area: "AI", label: "AI live replies", stage: "execution", status, message, ...(code ? { code } : {}) });
}
async function aiGateFailure<T>(readiness: { code: string; message: string }, reply: (status: number, body: Record<string, unknown>) => T): Promise<Awaited<T>> {
  const failure = validationFailure("config", readiness.code === "model" ? "AI_MODEL_UNAVAILABLE" : "AI_NOT_READY", readiness.message, "misconfigured", 503);
  await recordComponentStatus({ id: "ai:provider", area: "AI", label: "AI provider configuration", stage: "config", status: "misconfigured", code: failure.code, message: failure.message });
  return await reply(failure.httpStatus, { error: failure.message, code: failure.code, stage: failure.stage });
}
/** Everything before the engine runs; an early refusal comes back as `outcome` (plain JSON with its status). */
export async function prepareChatTurn(account: ChatAccount, request: ChatTurnRequest): Promise<{ turn: PreparedTurn } | { outcome: TurnOutcome }> {
  const message = typeof request.message === "string" ? request.message.trim() : "";
  if (!message) return fail(400, { error: "message is required" });
  if (message.length > CHAT_MESSAGE_MAX_LENGTH) return fail(400, { error: `message is too long (max ${CHAT_MESSAGE_MAX_LENGTH.toLocaleString("en-MY")} characters)` });
  const parsedAttachments = parseAttachments(request.attachments, CHAT_MESSAGE_MAX_LENGTH - message.length);
  if (!parsedAttachments.ok) return fail(400, { error: parsedAttachments.error, code: "ATTACHMENT_REJECTED" });
  const attachments = parsedAttachments.attachments;
  // G15: at most one message every few seconds per user — refused before anything is stored or charged
  const retryAfterMs = chatSendWait(account.id);
  if (retryAfterMs > 0) return fail(429, { error: "Please wait a moment before sending the next message.", code: "TOO_FAST", retryAfterMs });
  // the dock's language setting: UI language and the fallback reply language (the engine follows the message)
  const language = parseLanguage(request.language);
  const requested = requestedAssistant(account, request);
  if (typeof requested !== "string") {
    return fail(400, { error: `Unknown assistant "${requested.invalid}" — use admin, agent or member`, code: "ASSISTANT_UNKNOWN" });
  }
  const resolved = await resolvePolicy(account.id, requested);
  if (!resolved.ok) {
    const code = resolved.code === "ASSISTANT_OFF" ? "ASSISTANT_OFF" : resolved.code === "ASSISTANT_NOT_ALLOWED" ? "ASSISTANT_NOT_ALLOWED" : "ACCOUNT_INACTIVE";
    return fail(403, { error: resolved.message, code });
  }
  const { policy } = resolved;
  const key = policy.assistant;
  const profile = policy.profile;
  // Internal processing and cross-border transfer are both required before a provider call.
  if (!(await hasActiveConsent(account.id, "AI_PROCESSING_INTERNAL"))) {
    return fail(403, { error: "AI chat needs Internal AI processing consent. Enable it in Account → AI & data consent.", code: "AI_PROCESSING_CONSENT_REQUIRED" });
  }
  if (!(await hasActiveConsent(account.id, "CROSS_BORDER_AI"))) {
    return fail(403, { error: "AI chat needs Cross-border AI consent. Enable it in Account → AI & data consent.", code: "CROSS_BORDER_CONSENT_REQUIRED" });
  }
  const limitKey = policy.limitKey;
  const limits = await resolveLimits(limitKey);
  let reservationId: string | null = null;
  try {
  // Session: must belong to this user AND this assistant (another assistant's chat is "not found")
  const requestedSession = typeof request.sessionId === "string" ? request.sessionId.trim() : "";
  const existing = requestedSession ? await db.chatSession.findUnique({ where: { id: requestedSession }, select: { id: true, userId: true, assistant: true, model: true } }) : null;
  if (requestedSession && (!existing || existing.userId !== account.id || existing.assistant !== key)) return fail(404, { error: "Chat session not found" });
  // A prompt action of a block (GenUI): the block must be in this chat; the model gets a platform line
  let context: { blockId: string; action: string; note: string } | undefined;
  if (request.context !== undefined && request.context !== null) {
    if (!existing) return fail(400, { error: "A block action needs the chat it belongs to.", code: "INVALID_CONTEXT" });
    const resolved = await resolveBlockContext({ userId: account.id, sessionId: existing.id, context: request.context });
    if (!resolved.ok) return fail(resolved.status, { error: resolved.error, code: "INVALID_CONTEXT" });
    const { blockId, action } = request.context as BlockTurnContext;
    context = { blockId, action, note: resolved.note };
  }
  const readiness = await checkAiReadiness();
  if (!readiness.ok) return aiGateFailure(readiness, fail);
  // History (with meta, so earlier steps are replayed as an action trace)
  const history: StoredChatMessage[] = existing
    ? (await db.chatMessage.findMany({ where: { sessionId: existing.id }, orderBy: { createdAt: "desc" }, take: HISTORY_LOAD, select: { id: true, role: true, content: true, meta: true } }))
        .reverse()
        .map((row) => ({ id: row.id, role: row.role as StoredChatMessage["role"], content: row.content, meta: row.meta }))
    : [];
  // GenUI: the latest reply's blocks give the model one "UI shown" line (chat-history.ts)
  const withBlocks = latestReplyWithBlocks(history);
  if (withBlocks?.id) withBlocks.blocks = await blocksForMessages([withBlocks.id]);
  // Model of this message: the user's choice, else this chat's / their latest chat's choice, else the default
  let selection: ModelSelection;
  try {
    selection = await resolveModel(profile, {
      requested: typeof request.model === "string" ? request.model : null,
      preferred: existing?.model ?? (await preferredModelOf(account.id, key)),
      message,
      previousTier: previousAutoTier(history),
    }, account.role);
  } catch (e) {
    if (e instanceof ModelChoiceError) return fail(e.status, { error: e.message, code: "MODEL_NOT_ALLOWED" });
    throw e;
  }
  const selected = splitModelRef(selection.model);
  const selectedReadiness = await checkAiReadiness(selected.provider, selected.model);
  if (!selectedReadiness.ok) return aiGateFailure(selectedReadiness, fail);
  // Credits: this assistant's price for this model; today's free messages first, then the balance
  // check before the turn (welcome grant on first use)
  const billing = await chatBilling(account, profile, selection.model);
  let balanceSen = 0;
  const allowance = billing.charged ? await dailyFreeAllowance(account.id) : null;
  const free = (allowance?.freeMessagesLeft ?? 0) > 0;
  if (billing.charged) {
    balanceSen = (await db.user.findUnique({ where: { id: account.id }, select: { credits: true } }))?.credits ?? 0;
    if (balanceSen <= 0) {
      await ensureWelcomeGrant(account.id);
      balanceSen = (await db.user.findUnique({ where: { id: account.id }, select: { credits: true } }))?.credits ?? 0;
    }
    if (!free && balanceSen < billing.minimumBalanceSen) {
      return fail(402, { error: "Your AI credits are running low. Top up on the AI Credits page to continue.", code: "INSUFFICIENT_CREDITS", balanceSen, priceSenPer1k: billing.senPer1k, freeMessagesLeft: 0, dailyFreeMessages: allowance?.dailyFreeMessages ?? 0, freeResetsAt: allowance?.freeResetsAt ?? nextFreeReset() });
    }
  }
  // DB-backed tier quotas: reserved only after validation, session and AI readiness pass.
  const reserved = await reserveTurn({
    userId: account.id, assistant: key as AssistantKeyForLimits,
    sessionId: existing?.id ?? (typeof request.sessionId === "string" ? request.sessionId : "new"),
    limitKey, limits,
  });
  if (!reserved.ok) return fail(429, { error: reserved.message, code: reserved.code });
  reservationId = reserved.reservationId;
  const quotaReservationId = reserved.reservationId;
  const sessionId = existing
    ? existing.id
    : (await db.chatSession.create({ data: { userId: account.id, assistant: key, title: message.slice(0, 60), language, model: selection.requested } })).id;
  const actionStates = existing ? await historyActionStates(sessionId, history) : {};
  // Persist the user's message — counted right away, so a reply still being written shows up after a page reload.
  // The display content keeps a short attachment marker; the validated file text lives in meta and enters the
  // prompt only as its own fenced untrusted data block.
  const displayMessage = attachments.length > 0 ? `${message}\n\n${attachments.map((attachment) => `[Attached file: ${attachment.name}]`).join("\n")}` : message;
  const messageMeta = { ...(context ? { context } : {}), ...(attachments.length > 0 ? { attachments } : {}) };
  const userMessage = await db.chatMessage.create({
    data: {
      sessionId,
      role: "USER",
      content: displayMessage,
      ...(Object.keys(messageMeta).length > 0 ? { meta: JSON.stringify(messageMeta) } : {}),
    },
  });
  await db.chatSession.update({ where: { id: sessionId }, data: { lastMessageAt: new Date(), messageCount: { increment: 1 }, language, model: selection.requested } });
  const memoryCaller = await resolveMemoryCaller(account);
  const memoryScopes = resolveChatMemoryScopes({ assistant: key, account: memoryCaller, sessionId });
  const hasMemoryConsent = await hasActiveConsent(account.id, "AI_MEMORY");
  const modelLabel = profile.models.find((model) => model.ref === selection.model)?.label ?? selection.model;
  const siteName = (await db.setting.findUnique({ where: { key: "siteName" }, select: { value: true } }))?.value ?? "";
  const { lines: memoryLines, usage: memoryUsage, unavailable: memoryUnavailable } = await loadChatMemoryForPrompt(memoryScopes?.read ?? null, hasMemoryConsent, message);
  let summaryText: string | null = null;
  let summaryToMessageId: string | null = null;
  let summaryUnavailable = false;
  try {
    const summaryState = await loadChatSummaryPromptState(sessionId);
    summaryText = summaryState.text;
    summaryToMessageId = summaryState.toMessageId;
  } catch {
    summaryUnavailable = true;
  }
  const memoryPostTurn = hasMemoryConsent && hasDurableMemorySignal(message);
  const summaryPostTurn = summaryMayBeDueAfterTurn(history, summaryToMessageId);
  return {
    turn: {
      input: {
        assistant: key,
        profile,
        role: policy.actorRole,
        accountRole: actorRoleOf(account.role),
        model: splitModelRef(selection.model),
        language,
        history,
        userMessage: message,
        attachments,
        ...(context ? { platformNote: context.note } : {}),
        userId: account.id,
        userName: account.name || account.email,
        sessionId,
        maxToolSteps: limits.toolSteps,
        contextTokenCap: limits.contextTokens,
        creditsLine: creditsLineFor(billing, balanceSen, modelLabel, allowance),
        actionStates,
        siteName,
        memoryLines,
        memoryTokens: memoryUsage?.totalTokens ?? 0,
        ...(memoryUnavailable ? { memoryUnavailable: true } : {}),
        ...(summaryUnavailable ? { summaryUnavailable: true } : {}),
        ...(summaryText ? { summaryText } : {}),
      },
      account,
      key,
      profile,
      selection,
      billing,
      allowance,
      free,
      userMessageId: userMessage.id,
      quotaReservationId,
      ...(memoryUsage ? { memoryUsage } : {}),
      memoryPostTurn,
      summaryPostTurn,
    },
  };
  } catch (error) {
    if (reservationId) await releaseTurnReservation(reservationId, { restoreMessage: true });
    throw error;
  }
}
/**
 * Run the tool loop, charge credits and store the reply with its usage. Never throws.
 * `stop` (the request / stream abort) and POST /api/ai/chat/stop end the turn before its next AI
 * call or tool step; the stored reply then says what was done (meta.stopped) and only the AI calls
 * that completed are charged.
 */
export async function completeChatTurn(turn: PreparedTurn, onProgress?: (event: ChatTurnEvent) => void, deps?: ChatTurnDeps, stop?: AbortSignal): Promise<TurnOutcome> {
  const { input, profile, selection, billing } = turn;
  const { sessionId, userId } = input;
  const controller = new AbortController();
  const abort = () => controller.abort();
  if (stop?.aborted) controller.abort();
  stop?.addEventListener("abort", abort, { once: true });
  const untrack = trackRunningTurn(sessionId, controller);
  let quotaClosed = false;
  const closeQuota = async (result?: { tools: unknown[]; promptTokens: number; completionTokens: number; costUsd: number }) => {
    if (quotaClosed) return;
    quotaClosed = true;
    if (result) {
      await completeTurnReservation({
        reservationId: turn.quotaReservationId,
        toolSteps: result.tools.length,
        promptTokens: result.promptTokens,
        completionTokens: result.completionTokens,
        costUsd: result.costUsd,
      });
    } else {
      await releaseTurnReservation(turn.quotaReservationId);
    }
  };
  try {
    const result = await runChatTurn({ ...input, onProgress, signal: input.signal ?? controller.signal }, deps);
    await closeQuota(result);
    if (result.usageLogs.length > 0 && !result.partial) void recordAiRuntime("ok", `Reply completed with ${selection.model}.`);
    // G14: the provider answered again — an open AI incident is closed (no read while none is open)
    if (result.usageLogs.length > 0 && !result.partial) await resolveAiIncident();
    // Credits: tokens × this model's price on this assistant (min 1 sen); exempt roles, free assistants
    // and today's free messages pay nothing (a free reply is stored with creditsSen 0 and usage.free)
    const totalTokens = result.promptTokens + result.completionTokens;
    let creditsSen: number | null = turn.free ? 0 : null;
    let balanceAfter: number | null = null;
    // a turn stopped before any AI call completed used no tokens and costs nothing
    if (billing.charged && !turn.free && totalTokens > 0) {
      const charge = await chargeChatTokens({
        userId,
        tokens: totalTokens,
        senPer1k: billing.senPer1k,
        note: `AI chat · ${profile.name} · ${selection.model} · ${totalTokens.toLocaleString("en-MY")} tokens · ${billing.senPer1k} sen/1K · session ${sessionId}`,
      });
      creditsSen = charge.chargedSen;
      balanceAfter = charge.balanceAfter;
      await recordUsageCredits(result.usageLogs, charge.chargedSen, billing.senPer1k);
    }
    const costUsd = Math.round(result.costUsd * 1_000_000) / 1_000_000;
    const usage: ChatUsage = {
      model: result.model || splitModelRef(selection.model).model,
      modelRef: selection.model,
      promptTokens: result.promptTokens,
      completionTokens: result.completionTokens,
      totalTokens,
      creditsSen,
      priceSenPer1k: billing.charged ? billing.senPer1k : null,
      costUsd,
      ...(result.cachedTokens > 0 ? { cachedTokens: result.cachedTokens } : {}),
      ...(selection.auto ? { auto: { tier: selection.tier, reasons: selection.reasons } } : {}),
      ...(turn.free ? { free: true } : {}),
    };
    // the old top-level fields stay for older readers
    const memory = chatReplyMemoryMeta(turn.memoryUsage, input.summaryText);
    const meta = {
      tools: result.tools,
      ...(result.reasoning ? { reasoning: result.reasoning } : {}),
      costUsd,
      promptTokens: result.promptTokens,
      completionTokens: result.completionTokens,
      model: usage.model,
      language: result.language,
      usage,
      contextMeta: result.context,
      ...(result.knowledge ? { knowledge: result.knowledge } : {}),
      ...(memory ? { memory } : {}),
      ...(result.checks.length > 0 ? { engineChecks: result.checks } : {}),
      ...(result.partial ? { partial: true } : {}),
      ...(result.stopped ? { stopped: true } : {}),
      ...(result.mentionedListings ? { mentionedListings: result.mentionedListings } : {}),
      // GenUI: the reply's blocks in order (ChatBlock rows); replies without `ui` use the legacy adapter
      ...(result.blocks.length > 0 ? { ui: replyUiMeta(result.blocks) } : {}),
    };
    // Secrets (API keys) reach the user once in this response, but are masked everywhere they are stored
    if (result.secrets.length > 0) {
      await db.chatMessage.update({ where: { id: turn.userMessageId }, data: { content: maskSecrets(input.userMessage, result.secrets) } });
    }
    const reply = await db.chatMessage.create({
      data: {
        sessionId,
        role: "ASSISTANT",
        content: maskSecrets(result.text, result.secrets),
        meta: JSON.stringify(maskSecrets(meta, result.secrets)),
        model: selection.model,
        promptTokens: result.promptTokens,
        completionTokens: result.completionTokens,
        creditsSen,
        costUsd,
      },
    });
    if (turn.memoryUsage?.items.length) {
      const groups = new Map<string, { scope: RetrievedMemory["scope"]; ids: string[] }>();
      for (const item of turn.memoryUsage.items) {
        const key = `${item.scope.scopeType}:${item.scope.scopeId}:${item.scope.assistant}:${item.scope.namespace}`;
        const group = groups.get(key) ?? { scope: item.scope, ids: [] };
        group.ids.push(item.fact.id);
        groups.set(key, group);
      }
      for (const group of groups.values()) await recordMemoryUsage(group.scope, group.ids);
      await recordMemoryRetrieval({ items: turn.memoryUsage.items, actorId: userId, chatSessionId: sessionId, totalTokens: turn.memoryUsage.totalTokens });
    }
    const blocks = maskSecrets(result.blocks, result.secrets);
    if (blocks.length > 0) {
      // a failed block save must not turn a finished, charged reply into a failure: the dock shows the reply text
      await saveTurnBlocks({ sessionId, messageId: reply.id, turnId: turn.userMessageId, blocks }).catch((e: unknown) => console.error("saveTurnBlocks", e));
    }
    const totals = await db.chatSession.update({
      where: { id: sessionId },
      data: {
        lastMessageAt: new Date(),
        messageCount: { increment: 1 },
        promptTokens: { increment: result.promptTokens },
        completionTokens: { increment: result.completionTokens },
        creditsSen: { increment: creditsSen ?? 0 },
        costUsd: { increment: costUsd },
      },
      select: { promptTokens: true, completionTokens: true, creditsSen: true, costUsd: true },
    });
    const session: SessionUsage = { ...totals, costUsd: Math.round(totals.costUsd * 1_000_000) / 1_000_000 };
    return {
      status: 200,
      body: {
        sessionId,
        message: { id: reply.id, role: "ASSISTANT", content: result.text, meta, createdAt: reply.createdAt.toISOString() },
        blocks: blocks.map(clientBlock),
        usage,
        session,
        credits: {
          enabled: billing.creditsEnabled,
          exempt: billing.exempt,
          charged: billing.charged,
          balanceAfter,
          chargedSen: creditsSen,
          free: turn.free,
          dailyFreeMessages: turn.allowance?.dailyFreeMessages ?? 0,
          freeMessagesLeft: turn.allowance ? Math.max(0, turn.allowance.freeMessagesLeft - (turn.free ? 1 : 0)) : 0,
          freeResetsAt: turn.allowance?.freeResetsAt ?? nextFreeReset(),
        },
        model: { requested: selection.requested, used: selection.model, auto: selection.auto, tier: selection.tier, reasons: selection.reasons, ...(selection.fallback ? { fallback: selection.fallback } : {}) },
        actions: result.actions,
        memoryPending: turn.memoryPostTurn,
      },
    };
  } catch (e) {
    await releaseTurnReservation(turn.quotaReservationId);
    return failedTurn(turn, e);
  } finally {
    untrack();
    stop?.removeEventListener("abort", abort);
  }
}
/**
 * Nothing could be done: a friendly message (the provider's own error only for admins), stored as
 * the reply so the conversation does not look like it is still being answered after a reload. A
 * provider failure (G14) says "taking a short break … didn't count", is never charged nor counted as
 * a free message (no usage on the reply), and opens / updates the AI incident for the admins.
 */
async function failedTurn(turn: PreparedTurn, e: unknown): Promise<TurnOutcome> {
  const known = e instanceof ChatTurnError ? e : null;
  if (!known) console.error("POST /api/ai/chat", e);
  const error = known?.message ?? GENERIC_FAILURE;
  const cause = known ? classifyAiFailure(known.detail, known.notSetUp) : null;
  void recordAiRuntime("failing", (known?.detail ?? "Chat turn failed").slice(0, 300), known?.code ?? "CHAT_FAILED");
  if (known && cause) await recordAiFailure({ cause, userId: turn.account.id, detail: known.detail });
  else if (known) {
    // not an outage (empty completion, context too long, bad request, unknown): a normal error log, no incident
    await db.systemLog
      .create({ data: { level: "ERROR", source: "ai", action: "ai_chat_failed", message: `AI chat reply failed: ${known.detail}`.replace(/\s+/g, " ").slice(0, 500), meta: JSON.stringify({ userId: turn.account.id, sessionId: turn.input.sessionId }) } })
      .catch(() => {});
  }
  const { sessionId } = turn.input;
  await db.chatMessage
    .create({ data: { sessionId, role: "ASSISTANT", content: error, meta: JSON.stringify({ failed: true, ...(known ? { failure: known.code } : {}), tools: [], language: known?.language ?? turn.input.language }) } })
    .then(() => db.chatSession.update({ where: { id: sessionId }, data: { lastMessageAt: new Date(), messageCount: { increment: 1 } } }))
    .catch(() => {});
  return {
    status: known ? 503 : 500,
    body: {
      error,
      code: known?.code ?? "CHAT_FAILED",
      ...(cause ? { cause } : {}),
      ...(known ? { counted: false } : {}),
      ...(actorRoleOf(turn.account.role) === "ADMIN" && known?.detail ? { detail: known.detail.slice(0, 300) } : {}),
    },
  };
}
