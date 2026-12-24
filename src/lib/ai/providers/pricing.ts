/** Indicative pricing and cost calculation for the usage ledger. Pure, client-safe. */
import { AI_PROVIDER_PRESETS } from "./presets";
import type { AiModelsCache } from "./models";

export type CostEstimate = {
  costUsd: number | null;
  pricingKnown: boolean;
  /** where the pricing came from */
  source: "registry" | "synced" | "none";
};

/**
 * Internal pricing hints for COST ESTIMATION ONLY — never surfaced as a model
 * picker (the model list always comes from the provider's API). Used to price
 * usage-ledger rows when the provider does not return live pricing.
 */
const INTERNAL_PRICING: Record<string, { prompt: number; completion: number }> = {
  "openai/gpt-4o-mini": { prompt: 0.15, completion: 0.6 },
  "anthropic/claude-sonnet-4.5": { prompt: 3, completion: 15 },
  "deepseek/deepseek-chat-v3.1": { prompt: 0.27, completion: 1.1 },
  "claude-sonnet-4-5": { prompt: 3, completion: 15 },
  "claude-haiku-4-5": { prompt: 1, completion: 5 },
  "claude-opus-4-1": { prompt: 15, completion: 75 },
  "gpt-4o-mini": { prompt: 0.15, completion: 0.6 },
  "gpt-4o": { prompt: 2.5, completion: 10 },
  "gpt-4.1-mini": { prompt: 0.4, completion: 1.6 },
  "gpt-4.1": { prompt: 2, completion: 8 },
  "minimax-m2.5": { prompt: 0.3, completion: 1.2 },
  "minimax-m2": { prompt: 0.3, completion: 1.2 },
  "minimax-text-01": { prompt: 0.3, completion: 1.2 },
  "deepseek-chat": { prompt: 0.27, completion: 1.1 },
  "deepseek-reasoner": { prompt: 0.55, completion: 2.19 },
};

const REGISTRY_PRICING: Record<string, { prompt: number; completion: number }> = { ...INTERNAL_PRICING };
for (const preset of AI_PROVIDER_PRESETS) {
  for (const m of preset.knownModels) {
    if (typeof m.promptPrice === "number" && typeof m.completionPrice === "number") {
      REGISTRY_PRICING[m.id.toLowerCase()] = { prompt: m.promptPrice, completion: m.completionPrice };
    }
  }
}

/** USD per 1M prompt / completion tokens of a model. */
export type UsdTokenPricing = { prompt: number; completion: number };

/**
 * The model's known USD price per 1M tokens, or null when unknown.
 * Order: synced cache (passed in) → exact model id → suffix match (e.g.
 * "deepseek/deepseek-chat" matches "deepseek-chat").
 */
export function usdPricingFor(
  modelId: string,
  syncedPricing?: Record<string, UsdTokenPricing> | null,
): { pricing: UsdTokenPricing; source: "registry" | "synced" } | null {
  const key = modelId.toLowerCase().trim();
  const fromCache = syncedPricing?.[key];
  if (fromCache) return { pricing: fromCache, source: "synced" };
  const exact = REGISTRY_PRICING[key];
  if (exact) return { pricing: exact, source: "registry" };
  const suffixMatch = Object.entries(REGISTRY_PRICING).find(([id]) => key.endsWith(id) || key.endsWith(`/${id}`));
  return suffixMatch ? { pricing: suffixMatch[1], source: "registry" } : null;
}

/** Estimate the USD cost of one completion (null when the model's price is unknown). */
export function estimateAiCost(
  modelId: string,
  promptTokens: number,
  completionTokens: number,
  syncedPricing?: Record<string, UsdTokenPricing> | null,
): CostEstimate {
  const known = usdPricingFor(modelId, syncedPricing);
  if (!known) return { costUsd: null, pricingKnown: false, source: "none" };
  return {
    costUsd: (promptTokens / 1e6) * known.pricing.prompt + (completionTokens / 1e6) * known.pricing.completion,
    pricingKnown: true,
    source: known.source,
  };
}

/**
 * Conservative fallback cost for models without known pricing. Uses the highest registry rates so an
 * unpriced model still counts toward daily cost guards instead of costing zero.
 */
export function conservativeAiCostUsd(promptTokens: number, completionTokens: number): number {
  const rates = Object.values(REGISTRY_PRICING);
  const promptRate = Math.max(15, ...rates.map((rate) => rate.prompt));
  const completionRate = Math.max(75, ...rates.map((rate) => rate.completion));
  return (promptTokens / 1e6) * promptRate + (completionTokens / 1e6) * completionRate;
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
  const pricingFields = pricing as { prompt?: unknown; completion?: unknown };
  const prompt = Number(pricingFields.prompt);
  const completion = Number(pricingFields.completion);
  if (!Number.isFinite(prompt) || !Number.isFinite(completion)) return null;
  return { prompt: prompt * 1e6, completion: completion * 1e6 };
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
