/**
 * [INPUT]: depends on AiModelInfo from ./models and AiWireProtocol from @/lib/ai/contracts/protocol
 * [OUTPUT]: exports static presets, dynamic custom provider id helpers, customProviderPresetFrom, preset/flavor resolvers and setting keys
 * [POS]: client-safe source of truth for provider metadata and request conventions; runtime and settings UI consume it
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 *
 * Pure data + pure functions: safe on server and client. Adding a static
 * provider appends one entry to AI_PROVIDER_PRESETS; dynamic providers use
 * persisted `custom_<providerKey>` records through customProviderPresetFrom.
 */
import type { AiWireProtocol } from "@/lib/ai/contracts/protocol";
import type { AiModelInfo } from "./models";

export type StaticAiProviderId =
  | "openai-compatible"
  | "anthropic-compatible"
  | "openrouter"
  | "anthropic"
  | "chatgpt"
  | "google"
  | "minimax"
  | "deepseek"
  | "cloudflare-workers-ai"
  | "custom";

export type CustomProviderId = `custom_${string}`;

export type AiProviderId = StaticAiProviderId | CustomProviderId;

export type AiFlavor = AiWireProtocol;

export type AiModelDiscovery = "api" | "static" | "none";
export type AiCostMode = "static" | "synced" | "unknown";

export type AiProviderPreset = {
  id: AiProviderId;
  label: string;
  vendor: string;
  description: string;
  /** wire protocol used by the adapter */
  flavor: AiFlavor;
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
  /** optional absolute URL override for model discovery */
  modelsUrl?: string | null;
  discovery: AiModelDiscovery;
  capabilities: {
    network: boolean;
    networkNote: string;
    cost: AiCostMode;
  };
  knownModels: AiModelInfo[];
  /**
   * Accepted sampling temperature range. Requested values are clamped into it;
   * null = the provider's range is unknown, the value is sent as requested.
   */
  temperature: { min: number; max: number } | null;
};

/**
 * Preset shown in the settings dropdown before the admin has chosen one.
 * It is NOT an implicit runtime default: until a valid provider is saved in
 * the `aiProvider` setting, every AI call fails with a "choose a provider"
 * message that points to Admin → Settings → AI provider.
 */
export const DEFAULT_AI_PROVIDER: AiProviderId = "openrouter";

/** Where the admin configures the AI provider — used in every setup error */
export const AI_SETTINGS_LOCATION = "Admin → Settings → AI provider";

export const AI_PROVIDER_PRESETS: AiProviderPreset[] = [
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
    temperature: null,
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
    temperature: { min: 0, max: 1 },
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
    knownModels: [],
    temperature: { min: 0, max: 2 },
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
    knownModels: [],
    temperature: { min: 0, max: 1 },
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
    knownModels: [],
    temperature: { min: 0, max: 2 },
  },
  {
    id: "google",
    label: "Google — Gemini",
    vendor: "Google",
    description:
      "Gemini models through Google's OpenAI-compatible endpoint. Model discovery fetches the live list from your account; image, video and embedding models are detected and filtered by capability.",
    flavor: "openai",
    defaultBaseUrl: "https://generativelanguage.googleapis.com/v1beta",
    requiresBaseUrl: false,
    requiresApiKey: true,
    keySignupUrl: "https://aistudio.google.com/apikey",
    docsUrl: "https://ai.google.dev/gemini-api/docs/openai",
    chatPath: "openai/chat/completions",
    modelsPath: "openai/models",
    discovery: "api",
    capabilities: {
      network: false,
      networkNote: "Google's OpenAI-compatible endpoint does not expose server-side search in this integration.",
      cost: "unknown",
    },
    knownModels: [],
    temperature: { min: 0, max: 2 },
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
      { id: "MiniMax-M2.5", promptPrice: 0.3, completionPrice: 1.2, capabilities: ["text"] },
    ],
    temperature: { min: 0.01, max: 1 }, // MiniMax rejects 0 — range is (0, 1]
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
    knownModels: [],
    temperature: { min: 0, max: 2 },
  },
  {
    id: "cloudflare-workers-ai",
    label: "Cloudflare Workers AI — native",
    vendor: "Cloudflare Workers AI",
    description:
      "Cloudflare Workers AI native REST protocol. Base URL is https://api.cloudflare.com/client/v4/accounts/<ACCOUNT_ID>/ai/run and the API key is a Cloudflare API token with Workers AI permission.",
    flavor: "cloudflare-workers-ai",
    defaultBaseUrl: null,
    requiresBaseUrl: true,
    requiresApiKey: true,
    keyHint: "Cloudflare API token with Workers AI:Run permission",
    docsUrl: "https://developers.cloudflare.com/workers-ai/",
    chatPath: "",
    modelsPath: null,
    discovery: "none",
    capabilities: {
      network: false,
      networkNote: "Cloudflare Workers AI native REST exposes no portable web-search tool in this integration.",
      cost: "unknown",
    },
    knownModels: [],
    temperature: null,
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
    temperature: null,
  },
];

/** The custom preset is configurable between the two wire protocols */
export const CUSTOM_FLAVOR_SETTING_KEY = "aiCustomFlavor";

export const AI_PROVIDER_IDS = AI_PROVIDER_PRESETS.map((p) => p.id);

/** Dynamic custom-provider ids are `custom_<providerKey>` so `provider:model` refs stay unambiguous. */
export const CUSTOM_PROVIDER_PREFIX = "custom_";
export const CUSTOM_PROVIDER_KEY_PATTERN = /^[a-z][a-z0-9_-]{1,39}$/;

export function customProviderId(providerKey: string): CustomProviderId {
  return `${CUSTOM_PROVIDER_PREFIX}${providerKey}`;
}

export function isCustomProviderId(id: string | null | undefined): id is CustomProviderId {
  return typeof id === "string" && id.startsWith(CUSTOM_PROVIDER_PREFIX) && CUSTOM_PROVIDER_KEY_PATTERN.test(id.slice(CUSTOM_PROVIDER_PREFIX.length));
}

export function customProviderKeyFromId(id: string): string | null {
  return isCustomProviderId(id) ? id.slice(CUSTOM_PROVIDER_PREFIX.length) : null;
}

export function isStaticAiProviderId(id: string | null | undefined): id is StaticAiProviderId {
  return typeof id === "string" && (AI_PROVIDER_IDS as readonly string[]).includes(id);
}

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

/** True when the value is a static preset id or a valid custom provider id. */
export function isAiProviderId(id: string | null | undefined): id is AiProviderId {
  return isStaticAiProviderId(id) || isCustomProviderId(id);
}

export function getAiProvider(id: string | null | undefined): AiProviderPreset | null {
  if (isCustomProviderId(id)) return null;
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

/** Build a provider preset from a persisted custom-provider record (client-safe shape). */
export function customProviderPresetFrom(input: {
  providerKey: string;
  displayName: string;
  apiType: string;
  discoveryEndpoint?: string | null;
}): AiProviderPreset {
  const flavor: AiFlavor = input.apiType === "anthropic_compatible" || input.apiType === "anthropic" ? "anthropic" : "openai";
  const discovery = (input.discoveryEndpoint ?? "").trim();
  const absolute = /^https?:\/\//i.test(discovery);
  return {
    id: customProviderId(input.providerKey),
    label: input.displayName,
    vendor: input.displayName,
    description: `Custom provider (${flavor === "anthropic" ? "Anthropic" : "OpenAI"}-compatible endpoint).`,
    flavor,
    defaultBaseUrl: null,
    requiresBaseUrl: true,
    requiresApiKey: false,
    chatPath: flavor === "anthropic" ? "messages" : "chat/completions",
    modelsPath: discovery ? (absolute ? "models" : discovery.replace(/^\/+/, "")) : null,
    modelsUrl: absolute ? discovery : null,
    discovery: discovery ? "api" : "none",
    capabilities: { network: false, networkNote: "Network access is not enabled for custom providers.", cost: "unknown" },
    knownModels: [],
    temperature: null,
  };
}

/** Select the flavor that a request should use (custom presets can override) */
export function resolveAiFlavor(preset: AiProviderPreset, savedCustomFlavor: string | null | undefined): AiFlavor {
  if (preset.id === "custom") {
    return savedCustomFlavor === "anthropic" ? "anthropic" : "openai";
  }
  return preset.flavor;
}
