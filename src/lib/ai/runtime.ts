/**
 * Central AI provider runtime (server-only).
 *
 * ONE entry point for every AI call in the platform:
 *   runAiCompletion()  — chat/text generation via the configured provider
 *   syncAiModels()     — model discovery against the configured provider
 *   testAiConnection() — end-to-end health check used by the settings UI
 *
 * Every call is recorded in the AiUsageLog ledger (usage, tokens, cost,
 * duration, errors). Provider differences are isolated to the two wire
 * adapters in ./adapters (OpenAI chat-completions / Anthropic messages); both
 * read their configuration exclusively from the provider registry
 * (src/lib/ai/providers) and platform settings. There is no implicit
 * built-in provider: an unconfigured platform fails with a message that
 * points the admin to Admin → Settings → AI provider.
 */
import { db } from "@/lib/core/db";
import {
  AI_SETTINGS_LOCATION,
  estimateAiCost,
  pricingFromCache,
  resolveAiFlavor,
  type AiFlavor,
  type AiModelInfo,
  type AiModelsCache,
  type AiProviderPreset,
} from "@/lib/ai/providers";
import {
  persistProviderConfigFile,
  recordProviderConnection,
  resolveProviderRuntime,
  setConnection,
  type ProviderConnectionStatus,
} from "@/lib/ai/provider-config";
import { listProviderModels, type ProviderErrorKind } from "@/lib/ai/model-discovery";
import { openaiAdapter } from "@/lib/ai/adapters/openai";
import { anthropicAdapter } from "@/lib/ai/adapters/anthropic";
import { errorMessage } from "@/lib/core/api-client";
import { parseObj } from "@/lib/core/format";
import { gatewayBaseUrl } from "@/lib/ai/gateway";

// ---------------------------------------------------------------------------
// Configuration resolution
// ---------------------------------------------------------------------------

export type AiRuntimeMode = "auto" | "gateway" | "dev-direct";

/** Production always uses Cloudflare AI Gateway. Direct provider calls are dev/test only. */
export function aiRuntimeMode(): AiRuntimeMode {
  if (process.env.NODE_ENV === "production") return "gateway";
  const mode = (process.env.AI_RUNTIME_MODE ?? "").trim().toLowerCase();
  return mode === "gateway" || mode === "dev-direct" ? mode : "dev-direct";
}

export function isGatewayRuntime(): boolean {
  return aiRuntimeMode() === "gateway";
}

export type AiRuntimeConfig = {
  preset: AiProviderPreset;
  flavor: AiFlavor;
  apiKey: string;
  baseUrl: string | null;
  model: string;
  network: boolean;
  modelsCache: AiModelsCache;
  ready: boolean;
  missing: string[];
  runtimeMode: AiRuntimeMode;
};

/**
 * Single readiness rule for reads and model overrides. In Gateway mode a
 * missing Gateway base URL always blocks the call, even when an explicit
 * model override satisfies the provider's "Model" requirement.
 */
export function runtimeReady(
  config: Pick<AiRuntimeConfig, "missing" | "flavor">,
  mode: AiRuntimeMode = aiRuntimeMode(),
  env: Record<string, string | undefined> = process.env,
): boolean {
  if (config.missing.length > 0) return false;
  if (mode !== "gateway") return true;
  return Boolean(gatewayBaseUrl(config.flavor, env));
}

/**
 * The runtime configuration of the selected provider, or of `providerId` (an assistant may use a
 * model of any provider with a saved key: that provider's own key, base URL and model cache).
 */
export async function readAiConfig(providerId?: string): Promise<AiRuntimeConfig> {
  const runtime = await resolveProviderRuntime(providerId);
  const preset = runtime.preset;
  const flavor: AiFlavor = resolveAiFlavor(preset, await getSetting("aiCustomFlavor"));
  const model = runtime.selectedModel;

  const missing: string[] = [];
  if (!runtime.providerSelected) {
    // Nothing (or an unsupported legacy value) is saved — the other checks
    // would describe the placeholder preset, not a real choice.
    missing.push("Provider");
  } else {
    if (preset.requiresApiKey && !runtime.apiKey) missing.push("API key");
    if (preset.requiresBaseUrl && !runtime.baseUrl) missing.push("Base URL");
    if (!model) missing.push("Model");
  }

  return {
    preset,
    flavor,
    apiKey: runtime.apiKey,
    baseUrl: runtime.baseUrl,
    model,
    network: (await getSetting("aiNetworkAccess")) === "true" && preset.capabilities.network,
    modelsCache: runtime.modelsCache,
    ready: runtimeReady({ missing, flavor }, aiRuntimeMode()),
    missing,
    runtimeMode: aiRuntimeMode(),
  };
}

function withGatewayBaseUrl(config: AiRuntimeConfig): AiRuntimeConfig {
  const base = gatewayBaseUrl(config.flavor);
  if (!base) return config;
  return { ...config, baseUrl: base };
}

async function getSetting(key: string): Promise<string> {
  const row = await db.setting.findUnique({ where: { key }, select: { value: true } });
  return row?.value ?? "";
}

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

export type AiCompletionUsage = {
  promptTokens: number;
  completionTokens: number;
  estimated: boolean;
  /** prompt tokens the provider read from its prompt cache (part of promptTokens; absent when not reported) */
  cachedTokens?: number;
};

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

/**
 * Human-readable setup error. Shown to admins (copilot runs, test connection)
 * and to chat users, so it names WHAT is missing and WHERE to fix it.
 */
export function describeAiSetupProblem(cfg: Pick<AiRuntimeConfig, "missing" | "preset" | "runtimeMode" | "flavor">): string {
  if (cfg.missing.includes("Provider")) {
    return `The AI assistant is not set up yet — no AI provider has been chosen. An admin can choose one in ${AI_SETTINGS_LOCATION}.`;
  }
  if (cfg.runtimeMode === "gateway" && !gatewayBaseUrl(cfg.flavor)) {
    return "The AI assistant is not set up yet — Cloudflare AI Gateway is not configured. Set CLOUDFLARE_AI_GATEWAY_BASE_URL on the server.";
  }
  return `The AI provider (${cfg.preset.vendor}) is not fully set up — missing: ${cfg.missing.join(", ")}. An admin can complete it in ${AI_SETTINGS_LOCATION}.`;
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

/** Chat linkage of a ledger row (AiUsageLog.assistant / chatSessionId / userId). */
export type UsageContext = { assistant?: string; chatSessionId?: string; userId?: string };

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
  try {
    const effectiveCfg = isGatewayRuntime() ? withGatewayBaseUrl(config) : config;
    if (!config.ready) {
      throw new AiSetupError(describeAiSetupProblem(config));
    }
    const adapter = effectiveCfg.flavor === "anthropic" ? anthropicAdapter : openaiAdapter;
    const { text, usage, reasoning } = await adapter({
      cfg: effectiveCfg,
      system: opts.system,
      prompt: opts.prompt,
      messages: opts.messages,
      maxTokens: opts.maxTokens,
      temperature: opts.temperature,
      network: opts.network === true && config.network,
      signal: opts.signal,
      onReasoningDelta: opts.onReasoningDelta,
    });
    const latencyMs = Date.now() - started;
    const cost = estimateAiCost(model, usage.promptTokens, usage.completionTokens, pricingFromCache(config.modelsCache));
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
      meta: { pricingSource: cost.source, networkRequested: opts.network === true, agentKey: opts.agentKey ?? null, modelOverride: modelOverride || null, ...(usage.cachedTokens !== undefined ? { cachedTokens: usage.cachedTokens } : {}), ...opts.usageContext },
      usageContext: opts.usageContext,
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
    const message = errorMessage(e, "Unknown provider error");
    await logUsage({
      cfg: config,
      model,
      operation: opts.operation,
      status: opts.signal?.aborted ? "CANCELLED" : "ERROR",
      durationMs: Date.now() - started,
      errorMessage: message.slice(0, 500),
      meta: { agentKey: opts.agentKey ?? null, modelOverride: modelOverride || null, ...opts.usageContext },
      usageContext: opts.usageContext,
    });
    throw e;
  }
}

// ---------------------------------------------------------------------------
// Model discovery
// ---------------------------------------------------------------------------

export type SyncModelsResult =
  | { ok: true; count: number; syncedAt: string; source: "api" | "static"; models: AiModelInfo[]; pages: number }
  | { ok: false; kind: ProviderErrorKind; error: string };

/**
 * Fetch the model list for one provider (default: the selected one) straight
 * from the provider's API — following pagination — and persist it in that
 * provider's own cache. Connection status is recorded per provider:
 * success → connected, auth failure → invalid_key, anything else → error.
 */
export async function syncAiModels(providerId?: string): Promise<SyncModelsResult> {
  const runtime = await resolveProviderRuntime(providerId);
  const preset = runtime.preset;
  const flavor: AiFlavor = resolveAiFlavor(preset, await getSetting("aiCustomFlavor"));

  const result = await listProviderModels({ preset, flavor, apiKey: runtime.apiKey, baseUrl: runtime.baseUrl ?? "" });
  if (!result.ok) {
    const status: ProviderConnectionStatus =
      result.kind === "auth" ? "invalid_key" : result.kind === "config" ? runtime.entry.connection.status : "error";
    if (result.kind !== "config") await recordProviderConnection(preset.id, status, result.message);
    return { ok: false, kind: result.kind, error: result.message };
  }

  runtime.entry.modelsCache = { syncedAt: result.fetchedAt, source: preset.discovery === "static" ? "static" : "api", models: result.models };
  setConnection(runtime.entry, "connected", `${result.models.length} models fetched from ${preset.vendor}`);
  await persistProviderConfigFile(runtime.file);

  // Mirror the cache into the legacy global row when this is the selected
  // provider, so older readers keep working (the store remains the truth).
  const selectedRow = await db.setting.findUnique({ where: { key: "aiProvider" }, select: { value: true } });
  if (selectedRow?.value === preset.id) {
    const mirror = JSON.stringify({ syncedAt: result.fetchedAt, source: preset.discovery === "static" ? "static" : "api", providerId: preset.id, models: result.models });
    await db.setting.upsert({
      where: { key: "aiModelsCache" },
      update: { value: mirror },
      create: { key: "aiModelsCache", value: mirror, group: "ai", label: "AI models cache" },
    });
  }
  await db.systemLog.create({
    data: { level: "AUDIT", source: "ai-runtime", action: "models_sync", message: `Discovered ${result.models.length} models from ${preset.vendor} (${result.pages} page(s) fetched)` },
  });
  return { ok: true, count: result.models.length, syncedAt: result.fetchedAt, source: "api", models: result.models, pages: result.pages };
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
  | { ok: false; providerId: string; providerLabel: string; error: string };

/** End-to-end health check: configure → generate → usage → cost, one tiny call */
export async function testAiConnection(): Promise<TestConnectionResult> {
  const config = await readAiConfig();
  try {
    const result = await runAiCompletion({
      system: "You are a connectivity probe. Reply with exactly: OK",
      prompt: "Reply with exactly: OK",
      operation: "test-connection",
      maxTokens: 16,
      temperature: 0,
    });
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
    return {
      ok: false,
      providerId: config.preset.id,
      providerLabel: config.preset.vendor,
      error: errorMessage(e, "Unknown provider error"),
    };
  }
}
