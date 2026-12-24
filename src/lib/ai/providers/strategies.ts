/**
 * [INPUT]: depends on provider pricing parser types only; pure provider-specific hooks
 * [OUTPUT]: exports ProviderStrategy, providerStrategy and provider strategy registry
 * [POS]: provider strategy layer; keeps vendor-specific request/decorations/pricing rules out of wire adapters and discovery transport
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */
import type { UsdTokenPricing } from "./pricing";
import { normalizeOpenRouterPricing } from "./pricing";

export type ProviderStrategy = {
  /** Model id transform applied when provider network access is enabled. */
  networkModel?: (model: string) => string;
  /** Extra headers sent with completion requests. */
  requestHeaders?: Record<string, string>;
  /** Extra headers sent with provider model listing requests. */
  discoveryHeaders?: Record<string, string>;
  /** Provider-specific credential headers; return {} to omit auth (for example no-key local endpoints). */
  authHeaders?: (apiKey: string) => Record<string, string>;
  /** Parse provider-specific model listing pricing metadata. */
  parseModelPricing?: (pricing: unknown) => UsdTokenPricing | null;
  /** Route model listing through the active gateway when a gateway route mapping exists. */
  discoveryViaGateway?: boolean;
  /** Provider protocol uses its own native direct endpoint and does not map through gateway protocol prefixes. */
  nativeDirect?: { reason: string };
};

const PROVIDER_STRATEGIES: Record<string, ProviderStrategy> = {
  openrouter: {
    networkModel: (model) => `${model}:online`,
    requestHeaders: { "HTTP-Referer": "https://propertyzentra.local", "X-Title": "PropertyZentra" },
    discoveryHeaders: { "X-Title": "PropertyZentra" },
    parseModelPricing: normalizeOpenRouterPricing,
  },
  "cloudflare-workers-ai": {
    nativeDirect: {
      reason: "Cloudflare Workers AI native REST uses its own account endpoint and API token; direct native egress is the documented policy.",
    },
  },
};

export function providerStrategy(providerId: string | null | undefined): ProviderStrategy {
  return PROVIDER_STRATEGIES[providerId ?? ""] ?? {};
}

/** Register an additional provider strategy without editing wire adapters or discovery transport. */
export function registerProviderStrategy(providerId: string, strategy: ProviderStrategy): void {
  PROVIDER_STRATEGIES[providerId] = strategy;
}

/** Credential headers for one provider request; never sends placeholder auth when a provider has no key. */
export function providerAuthHeaders(
  providerId: string | null | undefined,
  apiKey: string,
  flavor: "openai" | "anthropic" | "cloudflare-workers-ai",
): Record<string, string> {
  const strategy = providerStrategy(providerId);
  if (strategy.authHeaders) return strategy.authHeaders(apiKey);
  const key = (apiKey ?? "").trim();
  if (!key) return {};
  return flavor === "anthropic" ? { "x-api-key": key } : { Authorization: `Bearer ${key}` };
}
