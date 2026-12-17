/**
 * Rows of Settings → AI provider → Credit prices (Q8): every model members and agents can be charged
 * for — the provider's selected model plus every model an assistant allows — with the price each
 * assistant actually charges. Pure: the same rules as the server (resolveCreditPrice with the Auto
 * role the assistant gives the model; an assistant's own price wins).
 */
import {
  FAST_MODEL_SEN_PER_1K,
  MAX_SEN_PER_1K,
  getAiProvider,
  isAiProviderId,
  pricingFromCache,
  resolveCreditPrice,
  toModelRef,
  usdPricingFor,
  type CreditPriceSource,
  type ModelTierSource,
  type UsdTokenPricing,
} from "@/lib/ai/providers";
import { assistantUsersExempt, exemptPriceLabel, type AdminAssistantView, type AdminModelChoice, type AssistantKey, type AssistantPriceSource, type ModelRef, type ModelTier } from "@/lib/ai/assistants/types";
import type { ProviderState } from "./ai-provider-types";

export const PRICE_SOURCE_LABEL: Record<AssistantPriceSource, string> = {
  admin: "your price",
  fast: "fast-model default",
  strong: "strong-model default",
  cost: "raised to the provider's cost",
  assistant: "the assistant's own price",
};

/** What one assistant charges for a model. */
export type AssistantCharge = {
  key: AssistantKey;
  assistant: string;
  senPer1k: number;
  source: AssistantPriceSource;
  tier: ModelTier;
  /** the assistant takes credits at all (off: replies are free there) */
  charges: boolean;
  /** every role that uses the assistant is exempt from credits (e.g. the Agent Assistant while agents are exempt) */
  usersExempt: boolean;
};

export type PriceRow = {
  ref: ModelRef;
  vendor: string;
  model: string;
  usd: UsdTokenPricing | null;
  /** the model chosen in Settings → AI provider for the active provider */
  inUse: boolean;
  /** how the model's Auto role was found ("unknown": not recognised — counts as fast) */
  tierSource: ModelTierSource | null;
  /** price without an assistant (the provider's model as the platform default) */
  platform: { senPer1k: number; source: CreditPriceSource };
  /** one entry per assistant that allows the model */
  charged: AssistantCharge[];
};

/** null = valid; otherwise the message for a typed price ("" = use the default). */
export function priceInputError(text: string): string | null {
  if (text.trim() === "") return null;
  const value = Number(text);
  if (!Number.isFinite(value)) return "Enter a number of sen, e.g. 2";
  if (!Number.isInteger(value)) return "Use whole sen (no decimals)";
  return value >= 0 && value <= MAX_SEN_PER_1K ? null : `Use a whole number from 0 to ${MAX_SEN_PER_1K.toLocaleString("en-MY")}`;
}

function splitRef(ref: ModelRef): { providerId: string; model: string } {
  const separator = ref.indexOf(":");
  return { providerId: ref.slice(0, separator), model: ref.slice(separator + 1) };
}

export function priceRows({
  providers,
  activeProviderId,
  assistants,
  choices,
  typedPrices,
  fastSenPer1k,
  usdToMyr,
  exemptRoles,
}: {
  providers: Record<string, ProviderState>;
  activeProviderId: string;
  assistants: AdminAssistantView[];
  choices: AdminModelChoice[];
  /** valid admin prices as typed (invalid / empty entries left out) */
  typedPrices: Record<ModelRef, number>;
  fastSenPer1k: number | null;
  usdToMyr: number;
  /** roles exempt from credits (creditsExemptRoles) */
  exemptRoles: readonly string[];
}): PriceRow[] {
  const fast = fastSenPer1k ?? FAST_MODEL_SEN_PER_1K;
  const refs = new Map<ModelRef, boolean>();
  for (const [id, entry] of Object.entries(providers)) {
    if (isAiProviderId(id) && entry.selectedModel.trim()) refs.set(toModelRef(id, entry.selectedModel), id === activeProviderId);
  }
  for (const view of assistants) for (const model of view.profile.models) if (!refs.has(model.ref)) refs.set(model.ref, false);

  const rows = [...refs.entries()].map(([ref, inUse]): PriceRow => {
    const { providerId, model } = splitRef(ref);
    const choice = choices.find((item) => item.ref === ref);
    const provider = providers[providerId];
    const usd = choice?.usd ?? (provider ? usdPricingFor(model, pricingFromCache({ ...provider.modelsCache, providerId }))?.pricing ?? null : null);
    const priceFor = (tier?: ModelTier) => resolveCreditPrice({ ref, adminPrices: typedPrices, fastSenPer1k: fast, usd, usdToMyr, tier: tier ?? choice?.tier });
    const charged = assistants.flatMap((view): AssistantCharge[] => {
      const allowed = view.profile.models.find((item) => item.ref === ref);
      if (!allowed) return [];
      const price = priceFor(allowed.tier);
      const own = allowed.creditSenPer1k;
      return [{
        key: view.profile.key,
        assistant: view.profile.name,
        senPer1k: own ?? price.senPer1k,
        source: own !== null ? "assistant" : price.source,
        tier: price.tier,
        charges: view.profile.chargeCredits,
        usersExempt: assistantUsersExempt(view.profile.key, exemptRoles),
      }];
    });
    const platform = priceFor();
    return {
      ref,
      vendor: choice?.providerLabel ?? getAiProvider(providerId)?.vendor ?? providerId,
      model,
      usd,
      inUse,
      tierSource: choice?.tierSource ?? null,
      platform: { senPer1k: platform.senPer1k, source: platform.source },
      charged,
    };
  });
  // the provider's model first, then the models assistants use, by name
  return rows.sort((a, b) => Number(b.inUse) - Number(a.inUse) || Number(b.charged.length > 0) - Number(a.charged.length > 0) || a.model.localeCompare(b.model));
}

/**
 * "Charged 3 sen / 1K tokens on every assistant (strong-model default)" or one part per assistant;
 * assistants whose users are all exempt say so instead of a charge: "Free for agents (exempt in Credits & payments)" (NEW1).
 */
export function chargedLine(row: PriceRow): string {
  if (row.charged.length === 0) return `Not used by an assistant yet · would cost ${row.platform.senPer1k} sen / 1K tokens (${PRICE_SOURCE_LABEL[row.platform.source]})`;
  const exempt = row.charged.filter((charge) => charge.charges && charge.usersExempt);
  const exemptPart = exempt.length ? exemptPriceLabel(exempt.map((charge) => charge.key)) : null;
  const paying = row.charged.filter((charge) => charge.charges && !charge.usersExempt);
  if (paying.length === 0) return exemptPart ?? "Used only by assistants that charge no credits";
  const first = paying[0];
  const charged = paying.every((charge) => charge.senPer1k === first.senPer1k && charge.source === first.source)
    ? `Charged ${first.senPer1k} sen / 1K tokens on ${paying.length === row.charged.length && paying.length > 1 ? "every assistant that uses it" : paying.map((charge) => charge.assistant).join(", ")} (${PRICE_SOURCE_LABEL[first.source]})`
    : `Charged ${paying.map((charge) => `${charge.senPer1k} sen on ${charge.assistant} (${PRICE_SOURCE_LABEL[charge.source]})`).join(" · ")} — per 1K tokens`;
  return exemptPart ? `${charged} · ${exemptPart.charAt(0).toLowerCase()}${exemptPart.slice(1)}` : charged;
}
