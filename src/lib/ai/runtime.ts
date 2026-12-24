/* eslint-disable max-lines -- central completion entry point owns ledger, routing and AI observability capture */
/**
 * [INPUT]: depends on provider config store, gateway route resolver, wire adapters, Prisma usage ledger, PostHog AI observability and custom sync status
 * [OUTPUT]: exports runAiCompletion, syncAiModels, testAiConnection, usage/credit helpers and runtime config re-exports
 * [POS]: single server-only AI execution entry point for chat, copilots, tests and model sync
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 *
 * Every call is recorded in the AiUsageLog ledger (usage, tokens, cost, duration,
 * errors). Provider differences are isolated to the two wire adapters in ./adapters
 * (OpenAI chat-completions / Anthropic messages); both read neutral contracts and the
 * effective gateway route. Provider errors are redacted before ledger/display writes. There is no implicit built-in
 * provider: an unconfigured platform fails with an admin-facing setup message.
 * PostHog AI Observability receives metadata only unless the signed-in member has AI content consent; admin
 * surfaces never send content.
 */
import { randomUUID } from "node:crypto";
import { db } from "@/lib/core/db";
import { captureAiGeneration } from "@/lib/analytics/observability";
import {
  estimateAiCost,
  conservativeAiCostUsd,
  pricingFromCache,
  resolveAiFlavor,
  type AiFlavor,
  type AiModelInfo,
} from "@/lib/ai/providers";
import {
  getEntry,
  loadProviderConfigFile,
  persistProviderConfigFile,
  recordProviderConnection,
  resolveProviderRuntime,
  setConnection,
  type ProviderConnectionStatus,
} from "@/lib/ai/provider-config";
import { withProviderConfigLock } from "@/lib/ai/provider-config-lock";
import { listProviderModels, type ProviderErrorKind } from "@/lib/ai/model-discovery";
import { openaiAdapter } from "@/lib/ai/adapters/openai";
import { anthropicAdapter } from "@/lib/ai/adapters/anthropic";
import { cloudflareWorkersAiAdapter } from "@/lib/ai/adapters/cloudflare-workers-ai";
import { resolveDiscoveryEgress, type EgressDecision } from "@/lib/ai/egress";
import type { AiCompletionUsage } from "@/lib/ai/contracts";
import { redactAiError } from "@/lib/ai/errors";
import { classifyAiError } from "@/lib/ai/error-taxonomy";
import { errorMessage } from "@/lib/core/api-client";
import { parseObj } from "@/lib/core/format";
import { setCustomProviderSyncResult } from "@/lib/ai/providers/custom";
import { isCatalogModelAllowed, recordProviderDiscovery } from "@/lib/ai/model-catalog";
import {
  aiRuntimeMode,
  describeAiSetupProblem,
  getSetting,
  readAiConfig,
  runtimeReady,
  withGatewayRoute,
  type AiRuntimeConfig,
} from "./runtime-config";

export {
  describeAiSetupProblem,
  readAiConfig,
  runtimeReady,
  type AiRuntimeConfig,
} from "./runtime-config";

// ---------------------------------------------------------------------------
// Usage ledger
// ---------------------------------------------------------------------------

type UsageLogInput = {
  cfg: AiRuntimeConfig;
  model: string;
  operation: string;
  /** CANCELLED: the user stopped the chat turn while this call was running (not a provider error, NEW7) */
  status: "SUCCESS" | "ERROR" | "CANCELLED";
  promptTokens?: number | null;
  completionTokens?: number | null;
  tokensEstimated?: boolean;
  costUsd?: number | null;
  pricingKnown?: boolean;
  durationMs?: number | null;
  errorMessage?: string | null;
  meta?: Record<string, unknown>;
  usageContext?: UsageContext;
};

/** Writes one ledger row; returns its id (null when the write failed — never fatal). */
async function logUsage(input: UsageLogInput): Promise<string | null> {
  const prompt = input.promptTokens ?? null;
  const completion = input.completionTokens ?? null;
  // AI PRODUCT ANALYTICS consent gates per-user telemetry. Provider calls still work;
  // only the analytics ledger omits identifiable chat rows when consent is withdrawn.
  if (input.usageContext?.userId) {
    const { hasActiveConsent } = await import("@/features/consent");
    if (!(await hasActiveConsent(input.usageContext.userId, "AI_PRODUCT_ANALYSIS"))) return null;
  }
  try {
    const row = await db.aiUsageLog.create({
      data: {
        providerId: input.cfg.preset.id,
        providerLabel: input.cfg.preset.vendor,
        flavor: input.cfg.flavor,
        model: input.model,
        operation: input.operation,
        status: input.status,
        promptTokens: prompt,
        completionTokens: completion,
        totalTokens: prompt !== null && completion !== null ? prompt + completion : null,
        tokensEstimated: input.tokensEstimated ?? false,
        costUsd: input.costUsd ?? null,
        pricingKnown: input.pricingKnown ?? false,
        networkEnabled: input.cfg.network,
        durationMs: input.durationMs ?? null,
        errorMessage: input.errorMessage ?? null,
        meta: input.meta ? JSON.stringify(input.meta) : null,
        assistant: input.usageContext?.assistant ?? null,
        chatSessionId: input.usageContext?.chatSessionId ?? null,
        userId: input.usageContext?.userId ?? null,
      },
      select: { id: true },
    });
    return row.id;
  } catch (e) {
    console.error("[AI runtime] failed to write usage log", e);
    return null;
  }
}

/** One completion's ledger row and its token count (a chat turn collects these). */
export type UsageLogRef = { id: string; tokens: number };

/**
 * Write the credits a chat reply was charged onto its ledger rows (meta.creditsSen), split by
 * tokens so the rows add up to the charge exactly (largest remainder). Never fatal.
 */
export async function recordUsageCredits(rows: UsageLogRef[], creditsSen: number, senPer1k: number): Promise<void> {
  if (rows.length === 0 || creditsSen <= 0) return;
  const totalTokens = rows.reduce((sum, row) => sum + row.tokens, 0);
  const shares = rows.map((row) => (totalTokens > 0 ? (row.tokens / totalTokens) * creditsSen : creditsSen / rows.length));
  const allocated = shares.map(Math.floor);
  let rest = creditsSen - allocated.reduce((sum, sen) => sum + sen, 0);
  for (const index of shares.map((share, i) => [share - Math.floor(share), i] as const).sort((a, b) => b[0] - a[0]).map(([, i]) => i)) {
    if (rest <= 0) break;
    allocated[index] += 1;
    rest -= 1;
  }
  try {
    const stored = await db.aiUsageLog.findMany({ where: { id: { in: rows.map((row) => row.id) } }, select: { id: true, meta: true } });
    for (const row of stored) {
      const meta = parseObj<Record<string, unknown>>(row.meta, {});
      const creditsForRow = allocated[rows.findIndex((r) => r.id === row.id)] ?? 0;
      await db.aiUsageLog.update({ where: { id: row.id }, data: { meta: JSON.stringify({ ...meta, creditsSen: creditsForRow, creditSenPer1k: senPer1k }) } });
    }
  } catch (e) {
    console.error("[AI runtime] failed to record credits on the usage log", e);
  }
}

// ---------------------------------------------------------------------------
// Completion result types (shared with the adapters)
// ---------------------------------------------------------------------------

export type { AiCompletionUsage } from "@/lib/ai/contracts";

export type AiCompletionResult = {
  text: string;
  usage: AiCompletionUsage;
  costUsd: number | null;
  pricingKnown: boolean;
  model: string;
  providerId: string;
  providerLabel: string;
  latencyMs: number;
  /** provider-native reasoning (reasoning_content, think blocks, thinking blocks), when returned */
  reasoning?: string;
  /** the usage-ledger row of this call (null when it could not be written) */
  usageLogId: string | null;
};

/**
 * The platform is not set up for AI (no provider, key or model). Its message is written for people
 * and says where to fix it, so callers show it as is and do not retry.
 */
export class AiSetupError extends Error {
  override name = "AiSetupError";
}

/** True for an AiSetupError (also when it crossed a module-instance boundary, where instanceof fails). */
export function isAiSetupError(error: unknown): error is AiSetupError {
  return error instanceof AiSetupError || (error instanceof Error && error.name === "AiSetupError");
}

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

export type RunAiCompletionOptions = {
  system: string;
  prompt: string;
  /** full conversation for chat-style operations (overrides prompt) */
  messages?: { role: "user" | "assistant"; content: string }[];
  /** free-form label recorded in the usage ledger, e.g. "agent:news_research" */
  operation: string;
  maxTokens?: number;
  temperature?: number;
  /** allow web access for providers that support it (ignored otherwise) */
  network?: boolean;
  /** copilot that made the call — recorded in the ledger meta */
  agentKey?: string;
  /** per-copilot / per-assistant model override; empty → the provider's selected model */
  model?: string;
  /** provider of the model override (an assistant's model may belong to another provider); empty → the selected provider */
  provider?: string;
  /** chat linkage recorded in the ledger (columns + meta): which assistant, conversation and account the call was for */
  usageContext?: UsageContext;
  /** aborts the provider request (the user stopped the chat turn); an aborted call has no usage */
  signal?: AbortSignal;
  /** receives the model's reasoning while it is generated (OpenAI-compatible providers stream the reply for it) */
  onReasoningDelta?: (text: string) => void;
};

/** Output token cap applied when a caller does not pass one (prevents provider-default runaway replies). */
export const DEFAULT_MAX_OUTPUT_TOKENS = 2048;

/** Chat linkage of a ledger row (AiUsageLog.assistant / chatSessionId / userId); traceId joins one turn's generations and spans. */
export type UsageContext = { assistant?: string; chatSessionId?: string; userId?: string; traceId?: string; accountRole?: string };

/**
 * Run one chat completion through the centrally configured provider and
 * record usage/tokens/cost in the ledger. Throws a descriptive error on
 * failure (an ERROR ledger row is written before rethrowing; a call the user stopped is written as CANCELLED).
 */
export async function runAiCompletion(opts: RunAiCompletionOptions): Promise<AiCompletionResult> {
  const config = await readAiConfig(opts.provider?.trim() || undefined);
  const modelOverride = (opts.model ?? "").trim();
  if (modelOverride) {
    // The adapters send config.model — an explicit override satisfies the "Model" requirement.
    config.model = modelOverride;
    config.missing = config.missing.filter((m) => m !== "Model");
  }
  // Re-evaluate with the same rule readAiConfig uses: an override must never
  // bypass the production Gateway requirement.
  config.ready = runtimeReady(config, config.runtimeMode);
  const model = config.model || "(unconfigured)";
  const started = Date.now();
  const traceId = opts.usageContext?.traceId || randomUUID();
  let gatewayUsed: string | undefined = config.gatewayId;
  let egressMode = config.egressMode ?? null;
  let egressReason = config.egressReason ?? null;
  let routeCategory = config.routeCategory ?? null;
  try {
    if (!config.ready) {
      throw new AiSetupError(describeAiSetupProblem(config));
    }
    if (modelOverride && !(await isCatalogModelAllowed(config.preset.id, modelOverride))) {
      throw new AiSetupError(
        `The model "${modelOverride}" is disabled or unavailable. An admin can enable it in Admin → AI → Models or pick another model.`,
      );
    }
    const effectiveCfg = await withGatewayRoute(config);
    egressMode = effectiveCfg.egressMode ?? egressMode;
    egressReason = effectiveCfg.egressReason ?? egressReason;
    routeCategory = effectiveCfg.routeCategory ?? routeCategory;
    gatewayUsed = effectiveCfg.egressMode === "gateway" ? effectiveCfg.gatewayId : undefined;
    const adapter = effectiveCfg.flavor === "anthropic"
      ? anthropicAdapter
      : effectiveCfg.flavor === "cloudflare-workers-ai"
        ? cloudflareWorkersAiAdapter
        : openaiAdapter;
    const { text, usage, reasoning, meta: upstreamMeta } = await adapter({
      cfg: effectiveCfg,
      system: opts.system,
      prompt: opts.prompt,
      messages: opts.messages,
      maxTokens: opts.maxTokens ?? DEFAULT_MAX_OUTPUT_TOKENS,
      temperature: opts.temperature,
      network: opts.network === true && config.network,
      signal: opts.signal,
      onReasoningDelta: opts.onReasoningDelta,
    });
    const latencyMs = Date.now() - started;
    const estimated = estimateAiCost(model, usage.promptTokens, usage.completionTokens, pricingFromCache(config.modelsCache));
    const cost = estimated.pricingKnown
      ? estimated
      : { ...estimated, costUsd: conservativeAiCostUsd(usage.promptTokens, usage.completionTokens), source: `${estimated.source}_conservative` };
    const usageLogId = await logUsage({
      cfg: config,
      model,
      operation: opts.operation,
      status: "SUCCESS",
      promptTokens: usage.promptTokens,
      completionTokens: usage.completionTokens,
      tokensEstimated: usage.estimated,
      costUsd: cost.costUsd,
      pricingKnown: cost.pricingKnown,
      durationMs: latencyMs,
      meta: {
        pricingSource: cost.source,
        networkRequested: opts.network === true,
        agentKey: opts.agentKey ?? null,
        modelOverride: modelOverride || null,
        gatewayId: gatewayUsed ?? null,
        egressMode,
        egressReason,
        routeCategory,
        upstreamRequestId: upstreamMeta?.upstreamRequestId ?? null,
        upstreamStatus: upstreamMeta?.upstreamStatus ?? null,
        upstreamLatencyMs: upstreamMeta?.upstreamLatencyMs ?? null,
        latencyMs,
        ...(usage.cachedTokens !== undefined ? { cachedTokens: usage.cachedTokens } : {}),
        ...opts.usageContext,
      },
      usageContext: opts.usageContext,
    });
    void captureAiGeneration({
      traceId,
      userId: opts.usageContext?.userId,
      chatSessionId: opts.usageContext?.chatSessionId,
      assistant: opts.usageContext?.assistant,
      accountRole: opts.usageContext?.accountRole,
      operation: opts.operation,
      provider: config.preset.vendor,
      model,
      system: opts.system,
      prompt: opts.prompt,
      messages: opts.messages,
      output: text,
      inputTokens: usage.promptTokens,
      outputTokens: usage.completionTokens,
      cachedTokens: usage.cachedTokens,
      costUsd: cost.costUsd,
      latencyMs,
      temperature: opts.temperature,
      maxTokens: opts.maxTokens ?? DEFAULT_MAX_OUTPUT_TOKENS,
      httpStatus: upstreamMeta?.upstreamStatus ?? null,
    });
    return {
      text,
      usage: { promptTokens: usage.promptTokens, completionTokens: usage.completionTokens, estimated: usage.estimated, ...(usage.cachedTokens !== undefined ? { cachedTokens: usage.cachedTokens } : {}) },
      costUsd: cost.costUsd,
      pricingKnown: cost.pricingKnown,
      model,
      providerId: config.preset.id,
      providerLabel: config.preset.vendor,
      latencyMs,
      reasoning,
      usageLogId,
    };
  } catch (e) {
    const message = redactAiError(errorMessage(e, "Unknown provider error"), 500);
    const classification = opts.signal?.aborted
      ? { category: "cancelled" as const, retryable: false, status: undefined }
      : classifyAiError(e, message);
    await logUsage({
      cfg: config,
      model,
      operation: opts.operation,
      status: opts.signal?.aborted ? "CANCELLED" : "ERROR",
      durationMs: Date.now() - started,
      errorMessage: message.slice(0, 500),
      meta: {
        agentKey: opts.agentKey ?? null,
        modelOverride: modelOverride || null,
        gatewayId: gatewayUsed ?? null,
        egressMode,
        egressReason,
        routeCategory,
        errorCategory: classification.category,
        retryable: classification.retryable,
        upstreamStatus: classification.status ?? null,
        ...opts.usageContext,
      },
      usageContext: opts.usageContext,
    });
    void captureAiGeneration({
      traceId,
      userId: opts.usageContext?.userId,
      chatSessionId: opts.usageContext?.chatSessionId,
      assistant: opts.usageContext?.assistant,
      accountRole: opts.usageContext?.accountRole,
      operation: opts.operation,
      provider: config.preset.vendor,
      model,
      system: opts.system,
      prompt: opts.prompt,
      messages: opts.messages,
      latencyMs: Date.now() - started,
      temperature: opts.temperature,
      maxTokens: opts.maxTokens ?? DEFAULT_MAX_OUTPUT_TOKENS,
      errorCategory: classification.category,
      httpStatus: classification.status ?? null,
    });
    throw e;
  }
}

// ---------------------------------------------------------------------------
// Model discovery
// ---------------------------------------------------------------------------

export type SyncModelsResult =
  | { ok: true; count: number; syncedAt: string; source: "api" | "static"; models: AiModelInfo[]; pages: number; egress: EgressDecision }
  | { ok: false; kind: ProviderErrorKind; error: string; egress: EgressDecision };

/**
 * Fetch the model list for one provider (default: the selected one) following
 * the explicit discovery egress policy, persist per-provider state and upsert
 * canonical catalog rows.
 */
export async function syncAiModels(providerId?: string): Promise<SyncModelsResult> {
  const runtime = await resolveProviderRuntime(providerId);
  const preset = runtime.preset;
  const flavor: AiFlavor = resolveAiFlavor(preset, await getSetting("aiCustomFlavor"));
  const egress = await resolveDiscoveryEgress({
    providerId: preset.id,
    flavor,
    runtimeMode: aiRuntimeMode(),
    discovery: preset.discovery,
    modelsPath: preset.modelsPath,
  });

  const result = await listProviderModels({
    preset,
    flavor,
    apiKey: runtime.apiKey,
    baseUrl: runtime.baseUrl ?? "",
    ...(egress.route ? { egress: { baseUrl: egress.route.baseUrl, modelsPath: egress.route.chatPath, headers: egress.route.headers } } : {}),
  });
  if (!result.ok) {
    const status: ProviderConnectionStatus =
      result.kind === "auth" ? "invalid_key" : result.kind === "config" ? runtime.entry.connection.status : "error";
    if (result.kind !== "config") await recordProviderConnection(preset.id, status, result.message);
    await setCustomProviderSyncResult(preset.id, { ok: false, message: result.message });
    return { ok: false, kind: result.kind, error: result.message, egress: egress.decision };
  }

  await withProviderConfigLock(async (tx) => {
    const { file } = await loadProviderConfigFile(tx);
    const { entry } = getEntry(file, preset.id);
    entry.modelsCache = { syncedAt: result.fetchedAt, source: preset.discovery === "static" ? "static" : "api", models: result.models };
    setConnection(entry, "connected", `${result.models.length} models fetched from ${preset.vendor}`);
    await persistProviderConfigFile(file, tx);
    await recordProviderDiscovery(
      preset.id,
      result.models.map((model) => ({
        modelId: model.id,
        displayName: model.label,
        capabilities: model.capabilities,
        promptPrice: model.promptPrice,
        completionPrice: model.completionPrice,
      })),
      {
        source: preset.discovery === "static" ? "static_preset" : "provider_sync",
        discoveredAt: result.fetchedAt,
      },
      tx,
    );
  });
  await setCustomProviderSyncResult(preset.id, { ok: true });
  await db.systemLog.create({
    data: {
      level: "AUDIT",
      source: "ai-runtime",
      action: "models_sync",
      message: `Discovered ${result.models.length} models from ${preset.vendor} (${result.pages} page(s) fetched)`,
      meta: JSON.stringify({
        providerId: preset.id,
        egressMode: egress.decision.mode,
        egressReason: egress.decision.reason,
        gatewayId: egress.decision.gatewayId ?? null,
        routeCategory: egress.decision.routeCategory,
      }),
    },
  });
  return {
    ok: true,
    count: result.models.length,
    syncedAt: result.fetchedAt,
    source: "api",
    models: result.models,
    pages: result.pages,
    egress: egress.decision,
  };
}

export type TestConnectionResult =
  | {
      ok: true;
      providerId: string;
      providerLabel: string;
      model: string;
      text: string;
      latencyMs: number;
      promptTokens: number;
      completionTokens: number;
      tokensEstimated: boolean;
      costUsd: number | null;
      pricingKnown: boolean;
    }
  | { ok: false; providerId: string; providerLabel: string; error: string; errorCategory?: string };

/** End-to-end health check: configure → generate → usage → cost, one tiny call */
export async function testAiConnection(providerId?: string): Promise<TestConnectionResult> {
  const config = await readAiConfig(providerId);
  try {
    const result = await runAiCompletion({
      system: "You are a connectivity probe. Reply with exactly: OK",
      prompt: "Reply with exactly: OK",
      operation: "test-connection",
      maxTokens: 16,
      temperature: 0,
      ...(providerId ? { provider: providerId } : {}),
    });
    await recordProviderConnection(config.preset.id, "connected", `${config.preset.vendor} responded in ${result.latencyMs}ms`).catch(() => undefined);
    return {
      ok: true,
      providerId: config.preset.id,
      providerLabel: config.preset.vendor,
      model: result.model,
      text: result.text.trim().slice(0, 120),
      latencyMs: result.latencyMs,
      promptTokens: result.usage.promptTokens,
      completionTokens: result.usage.completionTokens,
      tokensEstimated: result.usage.estimated,
      costUsd: result.costUsd,
      pricingKnown: result.pricingKnown,
    };
  } catch (e) {
    const message = redactAiError(errorMessage(e, "Unknown provider error"));
    const classification = classifyAiError(e, message);
    const status: ProviderConnectionStatus = classification.category === "auth" ? "invalid_key" : "error";
    // A setup failure is not a provider connection result — do not overwrite the saved status.
    if (config.ready) await recordProviderConnection(config.preset.id, status, message).catch(() => undefined);
    return {
      ok: false,
      providerId: config.preset.id,
      providerLabel: config.preset.vendor,
      error: message,
      errorCategory: classification.category,
    };
  }
}
