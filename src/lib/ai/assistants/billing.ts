/**
 * Assistant billing (DESIGN F5, owner decision 3) — one pricing system: the assistant's own price for
 * a model wins, otherwise the platform price of W5 (creditPriceFor / resolveCreditPrice:
 * admin price per model → fast/strong default, raised to the provider's cost when known). The tier is
 * the Auto role the assistant gives the model when set (owner: a model tagged "strong" without a price
 * costs 3 sen / 1K, "fast" the platform default).
 * Charging itself stays in src/lib/payments/credits.ts (chargeChatTokens).
 */
import { db } from "@/lib/core/db";
import { creditsForTokens, minimumBalanceSen, resolveCreditPrice, type CreditPrice, type UsdTokenPricing } from "@/lib/ai/providers";
import { creditPriceFor, isCreditExempt, isCreditsEnabled, readCreditPriceSettings } from "@/lib/payments/credits";
import type { AssistantBilling, AssistantKey, AssistantPriceSource, AssistantProfile, AssistantUsage30d, ModelRef, ModelTier } from "./types";

const DAY_MS = 24 * 60 * 60 * 1000;
const USAGE_WINDOW_DAYS = 30;
/** Replies sampled for the "≈ per question" median. */
const ESTIMATE_SAMPLE = 500;
/** Typical tokens per reply before there is usage data (DESIGN F5). */
const TYPICAL_REPLY_TOKENS: Record<AssistantKey, number> = { ADMIN: 10_000, AGENT: 5_000, MEMBER: 5_000 };

export type AssistantPrice = { senPer1k: number; source: AssistantPriceSource; tier: ModelTier };

/** A model's platform price (its own tier) and the platform price it gets when an assistant tags it fast / strong. */
export type PlatformCreditPrice = CreditPrice & { byTier: Record<ModelTier, number> };

/**
 * Platform prices of many models at once (the admin model list): the same rules as creditPriceFor,
 * with the price settings read once. `usd` is each model's known USD price per 1M tokens.
 */
export async function platformCreditPrices(models: { ref: ModelRef; usd: UsdTokenPricing | null; tier?: ModelTier }[]): Promise<Map<ModelRef, PlatformCreditPrice>> {
  const settings = await readCreditPriceSettings();
  const priceAs = (ref: ModelRef, usd: UsdTokenPricing | null, tier?: ModelTier) => resolveCreditPrice({ ref, ...settings, usd, tier });
  return new Map(
    models.map(({ ref, usd, tier }) => [
      ref,
      { ...priceAs(ref, usd, tier), byTier: { fast: priceAs(ref, usd, "fast").senPer1k, strong: priceAs(ref, usd, "strong").senPer1k } },
    ]),
  );
}

/** The price of a reply with this model on this assistant: the assistant's override, else the platform price for the model's Auto role. */
export async function assistantPrice(profile: Pick<AssistantProfile, "models">, ref: ModelRef): Promise<AssistantPrice> {
  const model = profile.models.find((item) => item.ref === ref);
  const platform = await creditPriceFor(ref, model?.tier);
  return typeof model?.creditSenPer1k === "number" ? { senPer1k: model.creditSenPer1k, source: "assistant", tier: platform.tier } : platform;
}

/**
 * Whether this user pays on this assistant, at which price, and the balance needed before a turn:
 * charged = the assistant charges credits AND credits are on AND the user's role is not exempt.
 */
export async function chatBilling(user: { role: string }, profile: Pick<AssistantProfile, "models" | "chargeCredits">, ref: ModelRef): Promise<AssistantBilling> {
  const [creditsEnabled, exempt, price] = await Promise.all([isCreditsEnabled(), isCreditExempt(user.role), assistantPrice(profile, ref)]);
  const charged = profile.chargeCredits && creditsEnabled && !exempt;
  return {
    charged,
    creditsEnabled,
    exempt,
    senPer1k: price.senPer1k,
    source: price.source,
    minimumBalanceSen: charged ? minimumBalanceSen(price.senPer1k) : 0,
  };
}

function median(values: number[]): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[middle] : Math.round((sorted[middle - 1] + sorted[middle]) / 2);
}

function windowStart(): Date {
  return new Date(Date.now() - USAGE_WINDOW_DAYS * DAY_MS);
}

/**
 * Median tokens per reply of this assistant (and model, when given) over the last 30 days; the typical
 * size before there is data. The dock's "≈ per question" uses the model's median, the Assistants page the assistant's.
 */
export async function typicalReplyTokens(key: AssistantKey, ref?: ModelRef): Promise<number> {
  const replies = await db.chatMessage.findMany({
    where: { role: "ASSISTANT", ...(ref ? { model: ref } : {}), createdAt: { gte: windowStart() }, session: { assistant: key } },
    orderBy: { createdAt: "desc" },
    take: ESTIMATE_SAMPLE,
    select: { promptTokens: true, completionTokens: true },
  });
  const sizes = replies.map((reply) => (reply.promptTokens ?? 0) + (reply.completionTokens ?? 0)).filter((tokens) => tokens > 0);
  return median(sizes) ?? TYPICAL_REPLY_TOKENS[key];
}

/** ≈ credits for a question of `tokens` tokens (0 for a free model). */
export function estimateSenPerQuestion(tokens: number, senPer1k: number): number {
  return senPer1k <= 0 ? 0 : creditsForTokens(tokens, senPer1k);
}

/** Replies, tokens, credits and provider cost of one assistant over the last 30 days (admin overview). */
export async function assistantUsage30d(key: AssistantKey): Promise<AssistantUsage30d> {
  const totals = await db.chatMessage.aggregate({
    where: { role: "ASSISTANT", createdAt: { gte: windowStart() }, session: { assistant: key } },
    _count: { _all: true },
    _sum: { promptTokens: true, completionTokens: true, creditsSen: true, costUsd: true },
  });
  return {
    messages: totals._count._all,
    tokens: (totals._sum.promptTokens ?? 0) + (totals._sum.completionTokens ?? 0),
    creditsSen: totals._sum.creditsSen ?? 0,
    costUsd: Math.round((totals._sum.costUsd ?? 0) * 1_000_000) / 1_000_000,
  };
}
