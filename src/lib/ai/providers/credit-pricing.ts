/**
 * Credit prices for AI chat — pure, client-safe (the settings UI shows the same numbers the server
 * charges). Prices are in sen per 1,000 tokens (prompt + completion) for a model reference
 * "provider:model" (DESIGN F5, owner decision 3):
 *
 *   price = admin price for the model (Setting aiModelCreditPrices, {"minimax:MiniMax-M2": 1})
 *        ?? default for the model's tier — fast: creditsDefaultSenPer1kTokens (1 sen), strong: 3 sen —
 *           raised to the provider's real cost when the model's USD price is known (never sold below cost)
 *   tier  = the Auto role an assistant gives the model (Assistants page) ?? derived from the model id / USD price
 *   charge = max(1, ceil(tokens / 1000 × price)) per reply; a price of 0 makes the model free.
 */
import type { UsdTokenPricing } from "./pricing";

/** Setting row: JSON object { "<provider>:<model>": senPer1kTokens } set by an admin. */
export const MODEL_CREDIT_PRICES_KEY = "aiModelCreditPrices";
/** Setting row: price for fast (and unrecognised) models without an admin price. */
export const DEFAULT_CREDIT_PRICE_KEY = "creditsDefaultSenPer1kTokens";

/** Edited in Settings → AI provider → Credit prices (saved through PUT /api/admin/settings). */
export const AI_CREDIT_PRICE_SETTING_KEYS = [MODEL_CREDIT_PRICES_KEY, DEFAULT_CREDIT_PRICE_KEY] as const;

export const FAST_MODEL_SEN_PER_1K = 1;
export const STRONG_MODEL_SEN_PER_1K = 3;
export const MAX_SEN_PER_1K = 1000;
/** Fallback USD→MYR rate when the creditsUsdToMyrRate setting is missing. */
export const DEFAULT_USD_TO_MYR = 4.7;

/** "provider:model", e.g. "minimax:MiniMax-M2". */
export type ModelRef = string;
export type ModelTier = "fast" | "strong";
/** admin: set in Settings → AI provider; fast / strong: tier default; cost: raised to the provider's cost */
export type CreditPriceSource = "admin" | ModelTier | "cost";
export type CreditPrice = { senPer1k: number; source: CreditPriceSource; tier: ModelTier };

export function toModelRef(providerId: string, model: string): ModelRef {
  return `${providerId}:${model.trim()}`;
}

/** Speed / budget variants of any family (checked first: "MiniMax-M2.7-highspeed", "gemini-2.5-flash", "gpt-4o-mini"). */
const FAST_MODEL_PATTERN = /highspeed|high-speed|flash|[-_.]mini\b|-mini-|nano|[-_.]lite\b|haiku|turbo|instant|[-_.]small\b|[-_.](?:7|8|9|12|14)b\b|-air\b/i;
/** Flagship / reasoning families (by id). */
const STRONG_MODEL_PATTERN = /opus|sonnet|gpt-4o|gpt-4\.1|gpt-5|(^|\/)o[1-9]\b|reasoner|deepseek-r1|-pro\b|ultra|qwen-max|qwen3-max|grok-[3-9]|minimax-m[1-9]|minimax-text|kimi-k2|glm-4\.[5-9]|claude-3-5|claude-[4-9]|gemini-[2-9](?:\.\d)?-pro|mistral-large|llama-[3-9](?:\.\d)?-[0-9]{2,3}b/i;
/** A known blended price at or above this (USD per 1M tokens) makes a model "strong". */
const STRONG_USD_PER_MILLION = 2;

/** USD per 1M tokens for a typical chat turn: prompt-heavy, about 3 prompt tokens per completion token. */
function blendedUsdPerMillion(pricing: UsdTokenPricing): number {
  return (3 * pricing.prompt + pricing.completion) / 4;
}

/** Where a model's tier comes from: its family is known, the catalog default role, its USD price, or a guess (fast) the admin should confirm. */
export type ModelTierSource = "known" | "catalog" | "price" | "unknown";

/** The Auto tier of a model from its id (known families) or USD price; unknown models count as fast. */
export function modelTierInfo(modelId: string, usd?: UsdTokenPricing | null): { tier: ModelTier; source: ModelTierSource } {
  if (FAST_MODEL_PATTERN.test(modelId)) return { tier: "fast", source: "known" };
  if (STRONG_MODEL_PATTERN.test(modelId)) return { tier: "strong", source: "known" };
  if (usd) return { tier: blendedUsdPerMillion(usd) >= STRONG_USD_PER_MILLION ? "strong" : "fast", source: "price" };
  return { tier: "fast", source: "unknown" };
}

export function modelTier(modelId: string, usd?: UsdTokenPricing | null): ModelTier {
  return modelTierInfo(modelId, usd).tier;
}

/** The provider's own cost in sen per 1K tokens, rounded up (null when the USD price is unknown). */
export function costFloorSenPer1k(usd: UsdTokenPricing | null | undefined, usdToMyr: number): number | null {
  if (!usd) return null;
  const rate = usdToMyr > 0 ? usdToMyr : DEFAULT_USD_TO_MYR;
  // USD per 1M → sen per 1K: ÷ 1000 tokens, × rate (RM), × 100 (sen)
  return Math.ceil((blendedUsdPerMillion(usd) * rate) / 10);
}

export function isValidSenPer1k(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= 0 && value <= MAX_SEN_PER_1K;
}

/** Admin prices from the setting; invalid entries are ignored. */
export function parseModelCreditPrices(raw: string | null | undefined): Record<ModelRef, number> {
  if (!raw) return {};
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};
    return Object.fromEntries(Object.entries(parsed as Record<string, unknown>).filter((entry): entry is [string, number] => entry[0].includes(":") && isValidSenPer1k(entry[1])));
  } catch {
    return {};
  }
}

/** null = valid; otherwise the human-readable violation (settings validator). */
export function modelCreditPricesViolation(raw: string): string | null {
  if (raw.length > 20_000) return `${MODEL_CREDIT_PRICES_KEY} exceeds 20k characters`;
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw || "{}");
  } catch {
    return `${MODEL_CREDIT_PRICES_KEY} must be valid JSON`;
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return `${MODEL_CREDIT_PRICES_KEY} must be a JSON object of "provider:model": sen per 1K tokens`;
  for (const [ref, price] of Object.entries(parsed as Record<string, unknown>)) {
    if (!/^[a-z0-9-]+:\S.{0,199}$/i.test(ref)) return `"${ref}" is not a model reference — write it as provider:model (e.g. minimax:MiniMax-M2)`;
    if (!isValidSenPer1k(price)) return `The price for ${ref} must be a whole number of sen per 1K tokens from 0 to ${MAX_SEN_PER_1K}`;
  }
  return null;
}

export type CreditPriceInput = {
  ref: ModelRef;
  adminPrices: Record<ModelRef, number>;
  /** creditsDefaultSenPer1kTokens (fast models) */
  fastSenPer1k: number;
  usd?: UsdTokenPricing | null;
  usdToMyr: number;
  /** the Auto role an assistant gives this model; replaces the tier derived from the model id / USD price */
  tier?: ModelTier;
};

/** The price a chat reply with this model is charged at, and where it comes from. */
export function resolveCreditPrice(input: CreditPriceInput): CreditPrice {
  const modelId = input.ref.slice(input.ref.indexOf(":") + 1);
  const tier = input.tier ?? modelTier(modelId, input.usd);
  const admin = input.adminPrices[input.ref];
  if (isValidSenPer1k(admin)) return { senPer1k: admin, source: "admin", tier };
  const base = tier === "strong" ? STRONG_MODEL_SEN_PER_1K : isValidSenPer1k(input.fastSenPer1k) ? input.fastSenPer1k : FAST_MODEL_SEN_PER_1K;
  const floor = costFloorSenPer1k(input.usd, input.usdToMyr);
  return floor !== null && floor > base ? { senPer1k: floor, source: "cost", tier } : { senPer1k: base, source: tier, tier };
}

/** Credits for one reply: tokens × price, at least 1 sen; 0 when the model is free. */
export function creditsForTokens(tokens: number, senPer1k: number): number {
  if (senPer1k <= 0) return 0;
  return Math.max(1, Math.ceil((Math.max(0, tokens) * senPer1k) / 1000));
}

/** Balance needed before a turn starts: about one small question (DESIGN F5); none for a free model. */
export function minimumBalanceSen(senPer1k: number): number {
  return senPer1k <= 0 ? 0 : Math.max(5, senPer1k * 4);
}
