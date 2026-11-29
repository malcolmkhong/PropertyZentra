/**
 * AI provider registry — THE single source of truth for provider presets,
 * capabilities, request conventions and indicative pricing.
 *
 * Adding a new provider = append one entry to AI_PROVIDER_PRESETS. The
 * settings UI (dropdown, dynamic fields, capability chips), the API
 * validators, the adapters and the usage/cost tracking all read from this
 * file — no other code needs to change.
 *
 * This module is pure data + pure functions: safe on server and client.
 */

export type AiProviderId =
  | "builtin-zai"
  | "openai-compatible"
  | "anthropic-compatible"
  | "openrouter"
  | "anthropic"
  | "chatgpt"
  | "minimax"
  | "deepseek"
  | "custom";

export type AiFlavor = "openai" | "anthropic";
export type AiModelInfo = {
  id: string;
  label?: string;
  /** USD per 1M prompt tokens (indicative when from registry) */
  promptPrice?: number;
  /** USD per 1M completion tokens (indicative when from registry) */
  completionPrice?: number;
};
export type AiModelDiscovery = "api" | "static" | "none";
export type AiCostMode = "static" | "synced" | "unknown";

export type AiProviderPreset = {
  id: AiProviderId;
  label: string;
  vendor: string;
  description: string;
  /** wire protocol used by the adapter (builtin uses the platform SDK instead) */
  flavor: AiFlavor;
  /** served by the platform's own sandbox SDK — no external account needed */
  isBuiltin?: boolean;
  defaultBaseUrl: string | null;
  requiresBaseUrl: boolean;
  requiresApiKey: boolean;
  keySignupUrl?: string;
  keyHint?: string;
  docsUrl?: string;
  /** path appended to the base URL for chat completions */
  chatPath: string;
  /** path appended to the base URL for model listing (null → no discovery) */
  modelsPath: string | null;
  discovery: AiModelDiscovery;
  capabilities: {
    network: boolean;
    networkNote: string;
    cost: AiCostMode;
  };
  knownModels: AiModelInfo[];
  swatch: [string, string, string];
};

export const DEFAULT_AI_PROVIDER: AiProviderId = "builtin-zai";
export const BUILTIN_DEFAULT_MODEL = "glm-4.6";

export const AI_PROVIDER_PRESETS: AiProviderPreset[] = [
  {
    id: "builtin-zai",
    label: "Built-in Z.ai GLM (sandbox)",
    vendor: "Z.ai",
    description:
      "The platform's own model pipeline. Works with zero configuration — used as the default so AI agents run out of the box. Tokens are estimated (the sandbox SDK does not report usage) and no cost is computed.",
    flavor: "openai",
    isBuiltin: true,
    defaultBaseUrl: null,
    requiresBaseUrl: false,
    requiresApiKey: false,
    chatPath: "chat/completions",
    modelsPath: null,
    discovery: "static",
    capabilities: {
      network: false,
      networkNote: "Agents use the platform's separate research pipeline for web search; the chat call itself has no network tool.",
      cost: "unknown",
    },
    knownModels: [{ id: BUILTIN_DEFAULT_MODEL, label: "GLM-4.6" }],
    swatch: ["#7A5C3E", "#A88B63", "#D9C7AE"],
  },
  {
    id: "openai-compatible",
    label: "OpenAI-compatible endpoint",
    vendor: "Any vendor",
    description:
      "Point at any server that speaks the OpenAI chat-completions protocol (vLLM, Ollama with OpenAI shim, LiteLLM proxy, Azure OpenAI gateway...).",
    flavor: "openai",
    defaultBaseUrl: null,
    requiresBaseUrl: true,
    requiresApiKey: true,
    keyHint: "Most self-hosted gateways accept any non-empty key",
    chatPath: "chat/completions",
    modelsPath: "models",
    discovery: "api",
    capabilities: {
      network: false,
      networkNote: "The plain OpenAI protocol has no portable web-search field — network access is not available for this preset.",
      cost: "unknown",
    },
    knownModels: [],
    swatch: ["#8896AB", "#B8C4D4", "#3C454D"],
  },
  {
    id: "anthropic-compatible",
    label: "Anthropic-compatible endpoint",
    vendor: "Any vendor",
    description:
      "Point at any server that speaks the Anthropic messages protocol (e.g. Claude-compatible proxies).",
    flavor: "anthropic",
    defaultBaseUrl: null,
    requiresBaseUrl: true,
    requiresApiKey: true,
    chatPath: "messages",
    modelsPath: "models",
    discovery: "api",
    capabilities: {
      network: false,
      networkNote: "Server-side web search is only available on the official Anthropic API — not exposed for generic endpoints.",
      cost: "unknown",
    },
    knownModels: [],
    swatch: ["#8C6E4C", "#C09A6B", "#5C4630"],
  },
  {
    id: "openrouter",
    label: "OpenRouter — multi-model gateway",
    vendor: "OpenRouter",
    description:
      "One key, hundreds of models from every major lab. Model discovery returns live pricing, which feeds cost tracking automatically.",
    flavor: "openai",
    defaultBaseUrl: "https://openrouter.ai/api/v1",
    requiresBaseUrl: false,
    requiresApiKey: true,
    keySignupUrl: "https://openrouter.ai/settings/keys",
    docsUrl: "https://openrouter.ai/docs",
    chatPath: "chat/completions",
    modelsPath: "models",
    discovery: "api",
    capabilities: {
      network: true,
      networkNote: "Enabled by appending ':online' to the model id — OpenRouter routes the request through its live web plugin.",
      cost: "synced",
    },
    knownModels: [
      { id: "openai/gpt-4o-mini", promptPrice: 0.15, completionPrice: 0.6 },
      { id: "anthropic/claude-sonnet-4.5", promptPrice: 3, completionPrice: 15 },
      { id: "deepseek/deepseek-chat-v3.1", promptPrice: 0.27, completionPrice: 1.1 },
    ],
    swatch: ["#6B7A8F", "#A9B4C2", "#2F3B49"],
  },
  {
    id: "anthropic",
    label: "Anthropic — Claude",
    vendor: "Anthropic",
    description:
      "Claude models via the official messages API, including server-side web search when enabled.",
    flavor: "anthropic",
    defaultBaseUrl: "https://api.anthropic.com/v1",
    requiresBaseUrl: false,
    requiresApiKey: true,
    keySignupUrl: "https://console.anthropic.com/settings/keys",
    docsUrl: "https://docs.anthropic.com/en/api/messages",
    chatPath: "messages",
    modelsPath: "models",
    discovery: "api",
    capabilities: {
      network: true,
      networkNote: "Enabled with Anthropic's server-side web_search tool — the model searches the live web during generation.",
      cost: "static",
    },
    knownModels: [
      { id: "claude-sonnet-4-5", promptPrice: 3, completionPrice: 15 },
      { id: "claude-haiku-4-5", promptPrice: 1, completionPrice: 5 },
      { id: "claude-opus-4-1", promptPrice: 15, completionPrice: 75 },
    ],
    swatch: ["#B4633A", "#E0A183", "#5C2E1A"],
  },
  {
    id: "chatgpt",
    label: "ChatGPT / OpenAI",
    vendor: "OpenAI",
    description:
      "OpenAI's official GPT models via chat completions.",
    flavor: "openai",
    defaultBaseUrl: "https://api.openai.com/v1",
    requiresBaseUrl: false,
    requiresApiKey: true,
    keySignupUrl: "https://platform.openai.com/api-keys",
    docsUrl: "https://platform.openai.com/docs/api-reference/chat",
    chatPath: "chat/completions",
    modelsPath: "models",
    discovery: "api",
    capabilities: {
      network: false,
      networkNote: "Web search on OpenAI requires the Responses API and search-enabled models — not part of this integration yet.",
      cost: "static",
    },
    knownModels: [
      { id: "gpt-4o-mini", promptPrice: 0.15, completionPrice: 0.6 },
      { id: "gpt-4o", promptPrice: 2.5, completionPrice: 10 },
      { id: "gpt-4.1-mini", promptPrice: 0.4, completionPrice: 1.6 },
      { id: "gpt-4.1", promptPrice: 2, completionPrice: 8 },
    ],
    swatch: ["#10A37F", "#7FD8BC", "#0B5E4A"],
  },
  {
    id: "minimax",
    label: "MiniMax",
    vendor: "MiniMax",
    description:
      "MiniMax M-series models through their OpenAI-compatible text endpoint.",
    flavor: "openai",
    defaultBaseUrl: "https://api.minimaxi.com/v1",
    requiresBaseUrl: false,
    requiresApiKey: true,
    keySignupUrl: "https://www.minimax.io/platform",
    docsUrl: "https://platform.minimaxi.com/docs",
    chatPath: "text/chatcompletion_v2",
    modelsPath: null,
    discovery: "none",
    capabilities: {
      network: false,
      networkNote: "MiniMax's text API exposes no web-search tool in this integration.",
      cost: "static",
    },
    knownModels: [
      { id: "MiniMax-M2", promptPrice: 0.3, completionPrice: 1.2 },
      { id: "MiniMax-Text-01", promptPrice: 0.3, completionPrice: 1.2 },
    ],
    swatch: ["#C0392B", "#E8A49C", "#7B241C"],
  },
  {
    id: "deepseek",
    label: "DeepSeek",
    vendor: "DeepSeek",
    description:
      "DeepSeek V3 chat and R1 reasoner via the official OpenAI-compatible API.",
    flavor: "openai",
    defaultBaseUrl: "https://api.deepseek.com/v1",
    requiresBaseUrl: false,
    requiresApiKey: true,
    keySignupUrl: "https://platform.deepseek.com/api_keys",
    docsUrl: "https://api-docs.deepseek.com",
    chatPath: "chat/completions",
    modelsPath: "models",
    discovery: "api",
    capabilities: {
      network: false,
      networkNote: "DeepSeek's API has no web-search tool.",
      cost: "static",
    },
    knownModels: [
      { id: "deepseek-chat", promptPrice: 0.27, completionPrice: 1.1 },
      { id: "deepseek-reasoner", promptPrice: 0.55, completionPrice: 2.19 },
    ],
    swatch: ["#4D6BFE", "#91A0FF", "#1E2C7A"],
  },
  {
    id: "custom",
    label: "Custom provider — advanced",
    vendor: "Self-hosted / any vendor",
    description:
      "Pick the wire protocol (OpenAI or Anthropic) and supply your own base URL. Use for self-hosted gateways, corporate proxies or future vendors.",
    flavor: "openai",
    defaultBaseUrl: null,
    requiresBaseUrl: true,
    requiresApiKey: false,
    keyHint: "Optional — leave empty for servers without auth",
    chatPath: "chat/completions",
    modelsPath: "models",
    discovery: "api",
    capabilities: {
      network: false,
      networkNote: "Network access depends on the protocol and gateway — not enabled for the custom preset.",
      cost: "unknown",
    },
    knownModels: [],
    swatch: ["#5D7B5A", "#9DBA98", "#2E452C"],
  },
];

/** The custom preset is configurable between the two wire protocols */
export const CUSTOM_FLAVOR_SETTING_KEY = "aiCustomFlavor";

export const AI_PROVIDER_IDS = AI_PROVIDER_PRESETS.map((p) => p.id);

/** Settings keys managed exclusively by the AI provider section */
export const AI_SETTING_KEYS = [
  "aiProvider",
  "aiApiKey",
  "aiBaseUrl",
  "aiModel",
  "aiNetworkAccess",
  "aiModelsCache",
  CUSTOM_FLAVOR_SETTING_KEY,
] as const;

/** Keys rendered by the AI section, not as generic inputs */
export const AI_AUX_SETTING_KEYS = new Set<string>(AI_SETTING_KEYS);

export function getAiProvider(id: string | null | undefined): AiProviderPreset | null {
  return AI_PROVIDER_PRESETS.find((p) => p.id === id) ?? null;
}

export function resolveAiProvider(id: string | null | undefined): AiProviderPreset {
  return getAiProvider(id) ?? getAiProvider(DEFAULT_AI_PROVIDER)!;
}

/** Effective base URL: saved override wins, otherwise the preset default */
export function resolveAiBaseUrl(preset: AiProviderPreset, savedBaseUrl: string | null | undefined): string | null {
  const saved = (savedBaseUrl ?? "").trim();
  if (saved) return saved.replace(/\/+$/, "");
  return preset.defaultBaseUrl ? preset.defaultBaseUrl.replace(/\/+$/, "") : null;
}

/** Select the flavor that a request should use (custom presets can override) */
export function resolveAiFlavor(preset: AiProviderPreset, savedCustomFlavor: string | null | undefined): AiFlavor {
  if (preset.id === "custom") {
    return savedCustomFlavor === "anthropic" ? "anthropic" : "openai";
  }
  return preset.flavor;
}

// ---------------------------------------------------------------------------
// Pricing & cost calculation
// ---------------------------------------------------------------------------

export type CostEstimate = {
  costUsd: number | null;
  pricingKnown: boolean;
  /** where the pricing came from */
  source: "registry" | "synced" | "none";
};

const REGISTRY_PRICING: Record<string, { prompt: number; completion: number }> = {};
for (const preset of AI_PROVIDER_PRESETS) {
  for (const m of preset.knownModels) {
    if (typeof m.promptPrice === "number" && typeof m.completionPrice === "number") {
      REGISTRY_PRICING[m.id.toLowerCase()] = { prompt: m.promptPrice, completion: m.completionPrice };
    }
  }
}

/**
 * Estimate the USD cost of one completion.
 * Order: exact model id → synced cache (passed in) → suffix match (e.g.
 * "deepseek/deepseek-chat" matches "deepseek-chat") → unknown.
 */
export function estimateAiCost(
  modelId: string,
  promptTokens: number,
  completionTokens: number,
  syncedPricing?: Record<string, { prompt: number; completion: number }> | null,
): CostEstimate {
  const key = modelId.toLowerCase().trim();
  const fromCache = syncedPricing?.[key];
  if (fromCache) {
    return {
      costUsd: (promptTokens / 1e6) * fromCache.prompt + (completionTokens / 1e6) * fromCache.completion,
      pricingKnown: true,
      source: "synced",
    };
  }
  const exact = REGISTRY_PRICING[key];
  if (exact) {
    return {
      costUsd: (promptTokens / 1e6) * exact.prompt + (completionTokens / 1e6) * exact.completion,
      pricingKnown: true,
      source: "registry",
    };
  }
  const suffixMatch = Object.entries(REGISTRY_PRICING).find(([id]) => key.endsWith(id) || key.endsWith(`/${id}`));
  if (suffixMatch) {
    const [, p] = suffixMatch;
    return {
      costUsd: (promptTokens / 1e6) * p.prompt + (completionTokens / 1e6) * p.completion,
      pricingKnown: true,
      source: "registry",
    };
  }
  return { costUsd: null, pricingKnown: false, source: "none" };
}

export function formatAiCost(costUsd: number | null): string {
  if (costUsd === null) return "—";
  if (costUsd === 0) return "$0.0000";
  if (costUsd < 0.01) return `$${costUsd.toFixed(6)}`;
  return `$${costUsd.toFixed(4)}`;
}

/** OpenRouter reports per-token prices as strings — normalise to per-1M USD */
export function normalizeOpenRouterPricing(pricing: unknown): { prompt: number; completion: number } | null {
  if (!pricing || typeof pricing !== "object") return null;
  const p = pricing as { prompt?: unknown; completion?: unknown };
  const prompt = Number(p.prompt);
  const completion = Number(p.completion);
  if (!Number.isFinite(prompt) || !Number.isFinite(completion)) return null;
  return { prompt: prompt * 1e6, completion: completion * 1e6 };
}

// ---------------------------------------------------------------------------
// Saved-models cache shape (stored in the aiModelsCache setting as JSON)
// ---------------------------------------------------------------------------

export type AiModelsCache = {
  syncedAt: string | null;
  source: "api" | "static" | null;
  /** preset id the cache was fetched for — caches are only valid per provider */
  providerId: string | null;
  models: AiModelInfo[];
};

export const EMPTY_AI_MODELS_CACHE: AiModelsCache = { syncedAt: null, source: null, providerId: null, models: [] };

export function parseAiModelsCache(raw: string | null | undefined): AiModelsCache {
  if (!raw) return EMPTY_AI_MODELS_CACHE;
  try {
    const parsed = JSON.parse(raw) as Partial<AiModelsCache>;
    if (!Array.isArray(parsed.models)) return EMPTY_AI_MODELS_CACHE;
    return {
      syncedAt: typeof parsed.syncedAt === "string" ? parsed.syncedAt : null,
      source: parsed.source === "api" || parsed.source === "static" ? parsed.source : null,
      providerId: typeof parsed.providerId === "string" ? parsed.providerId : null,
      models: parsed.models
        .filter((m): m is AiModelInfo => !!m && typeof (m as AiModelInfo).id === "string")
        .slice(0, 500),
    };
  } catch {
    return EMPTY_AI_MODELS_CACHE;
  }
}

/** Cache scoped to one provider — a cache fetched for another preset is stale */
export function cacheForProvider(cache: AiModelsCache, providerId: string): AiModelsCache {
  return cache.providerId === providerId ? cache : EMPTY_AI_MODELS_CACHE;
}

/** Flat pricing lookup built from the cache (id → per-1M prices) */
export function pricingFromCache(cache: AiModelsCache): Record<string, { prompt: number; completion: number }> {
  const out: Record<string, { prompt: number; completion: number }> = {};
  for (const m of cache.models) {
    if (typeof m.promptPrice === "number" && typeof m.completionPrice === "number") {
      out[m.id.toLowerCase()] = { prompt: m.promptPrice, completion: m.completionPrice };
    }
  }
  return out;
}
