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
 * adapters (OpenAI chat-completions / Anthropic messages) plus the built-in
 * sandbox SDK adapter; all of them read their configuration exclusively from
 * the provider registry (src/lib/ai-providers.ts) and platform settings.
 */
import { db } from "@/lib/db";
import {
  BUILTIN_DEFAULT_MODEL,
  DEFAULT_AI_PROVIDER,
  estimateAiCost,
  pricingFromCache,
  resolveAiFlavor,
  type AiFlavor,
  type AiModelInfo,
  type AiModelsCache,
  type AiProviderPreset,
} from "@/lib/ai-providers";
import {
  persistProviderConfigFile,
  recordProviderConnection,
  resolveProviderRuntime,
  setConnection,
  type ProviderConnectionStatus,
} from "@/lib/ai/provider-config";
import { listProviderModels, type ProviderErrorKind } from "@/lib/ai/model-discovery";
import ZAI from "z-ai-web-dev-sdk";

type ZAIInstance = Awaited<ReturnType<typeof ZAI.create>>;

const g = globalThis as unknown as { __rumahiqZai?: ZAIInstance };

/** Shared sandbox SDK instance (also used by the research pipeline) */
export async function getZAI(): Promise<ZAIInstance> {
  if (!g.__rumahiqZai) g.__rumahiqZai = await ZAI.create();
  return g.__rumahiqZai;
}

// ---------------------------------------------------------------------------
// Configuration resolution
// ---------------------------------------------------------------------------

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
};

export async function readAiConfig(): Promise<AiRuntimeConfig> {
  const rt = await resolveProviderRuntime();
  const preset = rt.preset;
  const flavor: AiFlavor = preset.isBuiltin ? "openai" : resolveAiFlavor(preset, await getSetting("aiCustomFlavor"));
  const model = rt.selectedModel || (preset.isBuiltin ? BUILTIN_DEFAULT_MODEL : "");

  const missing: string[] = [];
  if (preset.requiresApiKey && !rt.apiKey) missing.push("API key");
  if (preset.requiresBaseUrl && !rt.baseUrl) missing.push("Base URL");
  if (!model) missing.push("Model");

  return {
    preset,
    flavor,
    apiKey: rt.apiKey,
    baseUrl: rt.baseUrl,
    model,
    network: (await getSetting("aiNetworkAccess")) === "true" && preset.capabilities.network,
    modelsCache: rt.modelsCache,
    ready: missing.length === 0,
    missing,
  };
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
  status: "SUCCESS" | "ERROR";
  promptTokens?: number | null;
  completionTokens?: number | null;
  tokensEstimated?: boolean;
  costUsd?: number | null;
  pricingKnown?: boolean;
  durationMs?: number | null;
  errorMessage?: string | null;
  meta?: Record<string, unknown>;
};

async function logUsage(input: UsageLogInput): Promise<void> {
  const prompt = input.promptTokens ?? null;
  const completion = input.completionTokens ?? null;
  try {
    await db.aiUsageLog.create({
      data: {
        providerId: input.cfg.preset.id,
        providerLabel: input.cfg.preset.vendor,
        flavor: input.cfg.preset.isBuiltin ? "builtin" : input.cfg.flavor,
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
      },
    });
  } catch (e) {
    console.error("[AI runtime] failed to write usage log", e);
  }
}

const estTokens = (text: string): number => Math.ceil((text ?? "").length / 4);

// ---------------------------------------------------------------------------
// Wire adapters
// ---------------------------------------------------------------------------

export type AiCompletionUsage = {
  promptTokens: number;
  completionTokens: number;
  estimated: boolean;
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
};

type ChatMessageInput = { role: "user" | "assistant"; content: string };

type AdapterArgs = {
  cfg: AiRuntimeConfig;
  system: string;
  prompt: string;
  /** full conversation (chat dock); when provided, adapters use it instead of system+prompt */
  messages?: ChatMessageInput[];
  maxTokens?: number;
  temperature?: number;
  network: boolean;
};

async function fetchWithTimeout(url: string, init: RequestInit, timeoutMs = 120_000): Promise<Response> {
  const controller = new AbortController();
  const t = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(t);
  }
}

function readApiError(body: unknown, status: number): string {
  if (body && typeof body === "object") {
    const b = body as { error?: unknown; message?: unknown };
    if (typeof b.error === "string") return b.error;
    if (typeof b.message === "string") return b.message;
    if (b.error && typeof b.error === "object") {
      const e = b.error as { message?: unknown };
      if (typeof e.message === "string") return e.message;
    }
  }
  return `Provider returned HTTP ${status}`;
}

/** OpenAI chat-completions wire protocol (also used by OpenRouter, DeepSeek, MiniMax...) */
async function openaiAdapter(args: AdapterArgs): Promise<{ text: string; usage: AiCompletionUsage }> {
  const { cfg, system, prompt, maxTokens, temperature, network, messages } = args;
  if (!cfg.baseUrl) throw new Error("Base URL is not configured for this provider");

  const model = network && cfg.preset.id === "openrouter" ? `${cfg.model}:online` : cfg.model;
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    Authorization: `Bearer ${cfg.apiKey || "sk-no-key-required"}`,
  };
  if (cfg.preset.id === "openrouter") {
    headers["HTTP-Referer"] = "https://rumahiq.local";
    headers["X-Title"] = "RumahIQ";
  }

  const body: Record<string, unknown> = {
    model,
    messages: messages ?? [
      { role: "system", content: system },
      { role: "user", content: prompt },
    ],
  };
  if (typeof maxTokens === "number" && maxTokens > 0) body.max_tokens = maxTokens;
  if (typeof temperature === "number") body.temperature = temperature;

  const url = `${cfg.baseUrl}/${cfg.preset.chatPath.replace(/^\/+/, "")}`;
  const started = Date.now();
  let res: Response;
  try {
    res = await fetchWithTimeout(url, { method: "POST", headers, body: JSON.stringify(body) });
  } catch (e) {
    const msg = e instanceof Error ? e.message : "network error";
    throw new Error(`Could not reach ${url} — ${msg}`);
  }
  const latencyMs = Date.now() - started;
  const json: unknown = await res.json().catch(() => null);
  if (!res.ok) {
    throw new Error(`${cfg.preset.vendor} request failed (HTTP ${res.status}): ${readApiError(json, res.status)}`);
  }
  const data = json as {
    choices?: { message?: { content?: string | null } }[];
    usage?: { prompt_tokens?: number; completion_tokens?: number };
  };
  const text = data.choices?.[0]?.message?.content ?? "";
  if (!text) throw new Error(`${cfg.preset.vendor} returned an empty completion`);
  return {
    text,
    usage: {
      promptTokens: data.usage?.prompt_tokens ?? estTokens(system + prompt),
      completionTokens: data.usage?.completion_tokens ?? estTokens(text),
      estimated: !data.usage,
    },
  };
}

/** Anthropic messages wire protocol */
async function anthropicAdapter(args: AdapterArgs): Promise<{ text: string; usage: AiCompletionUsage }> {
  const { cfg, system, prompt, maxTokens, network, messages } = args;
  if (!cfg.baseUrl) throw new Error("Base URL is not configured for this provider");

  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    "x-api-key": cfg.apiKey,
    "anthropic-version": "2023-06-01",
  };

  const body: Record<string, unknown> = {
    model: cfg.model,
    max_tokens: typeof maxTokens === "number" && maxTokens > 0 ? maxTokens : 2048,
    system,
    messages: messages ?? [{ role: "user", content: prompt }],
  };
  if (network) {
    // Anthropic server-side web search tool — the model can query the live web
    body.tools = [{ type: "web_search_20250305", name: "web_search" }];
  }

  const url = `${cfg.baseUrl}/${cfg.preset.chatPath.replace(/^\/+/, "")}`;
  const started = Date.now();
  let res: Response;
  try {
    res = await fetchWithTimeout(url, { method: "POST", headers, body: JSON.stringify(body) });
  } catch (e) {
    const msg = e instanceof Error ? e.message : "network error";
    throw new Error(`Could not reach ${url} — ${msg}`);
  }
  const latencyMs = Date.now() - started;
  const json: unknown = await res.json().catch(() => null);
  if (!res.ok) {
    throw new Error(`${cfg.preset.vendor} request failed (HTTP ${res.status}): ${readApiError(json, res.status)}`);
  }
  const data = json as {
    content?: { type?: string; text?: string }[];
    usage?: { input_tokens?: number; output_tokens?: number };
  };
  const text = (data.content ?? [])
    .filter((c) => c?.type === "text" && typeof c.text === "string")
    .map((c) => c.text)
    .join("\n")
    .trim();
  if (!text) throw new Error(`${cfg.preset.vendor} returned an empty completion`);
  return {
    text,
    usage: {
      promptTokens: data.usage?.input_tokens ?? estTokens(system + prompt),
      completionTokens: data.usage?.output_tokens ?? estTokens(text),
      estimated: !data.usage,
    },
  };
}

/** Built-in sandbox SDK adapter (no external account; usage estimated) */
async function builtinAdapter(args: Pick<AdapterArgs, "system" | "prompt" | "messages">): Promise<{ text: string; usage: AiCompletionUsage }> {
  const zai = await getZAI();
  const completion = await zai.chat.completions.create({
    messages: args.messages
      ? [{ role: "assistant", content: args.system }, ...args.messages]
      : [
          { role: "assistant", content: args.system },
          { role: "user", content: args.prompt },
        ],
    thinking: { type: "disabled" },
  });
  const text = completion.choices[0]?.message?.content ?? "";
  if (!text) throw new Error("Built-in model returned an empty completion");
  return {
    text,
    usage: {
      promptTokens: estTokens(args.system + args.prompt),
      completionTokens: estTokens(text),
      estimated: true,
    },
  };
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
  agentKey?: string;
};

/**
 * Run one chat completion through the centrally configured provider and
 * record usage/tokens/cost in the ledger. Throws a descriptive error on
 * failure (an ERROR ledger row is written before rethrowing).
 */
export async function runAiCompletion(opts: RunAiCompletionOptions): Promise<AiCompletionResult> {
  const cfg = await readAiConfig();
  const model = cfg.model || "(unconfigured)";
  const started = Date.now();
  try {
    if (!cfg.ready) {
      throw new Error(`AI provider is not configured — missing: ${cfg.missing.join(", ")} (Admin → Settings → AI provider)`);
    }
    let text: string;
    let usage: AiCompletionUsage;
    if (cfg.preset.isBuiltin) {
      ({ text, usage } = await builtinAdapter({ system: opts.system, prompt: opts.prompt, messages: opts.messages }));
    } else if (cfg.flavor === "anthropic") {
      ({ text, usage } = await anthropicAdapter({ cfg, system: opts.system, prompt: opts.prompt, messages: opts.messages, maxTokens: opts.maxTokens, temperature: opts.temperature, network: opts.network === true && cfg.network }));
    } else {
      ({ text, usage } = await openaiAdapter({ cfg, system: opts.system, prompt: opts.prompt, messages: opts.messages, maxTokens: opts.maxTokens, temperature: opts.temperature, network: opts.network === true && cfg.network }));
    }
    const latencyMs = Date.now() - started;
    const cost = estimateAiCost(model, usage.promptTokens, usage.completionTokens, pricingFromCache(cfg.modelsCache));
    await logUsage({
      cfg,
      model,
      operation: opts.operation,
      status: "SUCCESS",
      promptTokens: usage.promptTokens,
      completionTokens: usage.completionTokens,
      tokensEstimated: usage.estimated,
      costUsd: cost.costUsd,
      pricingKnown: cost.pricingKnown,
      durationMs: latencyMs,
      meta: { pricingSource: cost.source, networkRequested: opts.network === true },
    });
    return {
      text,
      usage: { promptTokens: usage.promptTokens, completionTokens: usage.completionTokens, estimated: usage.estimated },
      costUsd: cost.costUsd,
      pricingKnown: cost.pricingKnown,
      model,
      providerId: cfg.preset.id,
      providerLabel: cfg.preset.vendor,
      latencyMs,
    };
  } catch (e) {
    const message = e instanceof Error ? e.message : "Unknown provider error";
    await logUsage({
      cfg,
      model,
      operation: opts.operation,
      status: "ERROR",
      durationMs: Date.now() - started,
      errorMessage: message.slice(0, 500),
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
  const rt = await resolveProviderRuntime(providerId);
  const preset = rt.preset;
  const flavor: AiFlavor = preset.isBuiltin ? "openai" : resolveAiFlavor(preset, await getSetting("aiCustomFlavor"));

  const result = await listProviderModels({ preset, flavor, apiKey: rt.apiKey, baseUrl: rt.baseUrl ?? "" });
  if (!result.ok) {
    const status: ProviderConnectionStatus =
      result.kind === "auth" ? "invalid_key" : result.kind === "config" ? rt.entry.connection.status : "error";
    if (result.kind !== "config") await recordProviderConnection(preset.id, status, result.message);
    return { ok: false, kind: result.kind, error: result.message };
  }

  rt.entry.modelsCache = { syncedAt: result.fetchedAt, source: preset.discovery === "static" ? "static" : "api", models: result.models };
  setConnection(rt.entry, "connected", `${result.models.length} models fetched from ${preset.vendor}`);
  await persistProviderConfigFile(rt.file);

  // Mirror the cache into the legacy global row when this is the selected
  // provider, so older readers keep working (the store remains the truth).
  const selectedRow = await db.setting.findUnique({ where: { key: "aiProvider" }, select: { value: true } });
  if ((selectedRow?.value ?? DEFAULT_AI_PROVIDER) === preset.id) {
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
  const cfg = await readAiConfig();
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
      providerId: cfg.preset.id,
      providerLabel: cfg.preset.vendor,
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
      providerId: cfg.preset.id,
      providerLabel: cfg.preset.vendor,
      error: e instanceof Error ? e.message : "Unknown provider error",
    };
  }
}
