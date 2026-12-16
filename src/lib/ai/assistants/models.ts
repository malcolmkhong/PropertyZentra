/**
 * [INPUT]: depends on provider config store, custom provider records, provider presets and assistant profile helpers
 * [OUTPUT]: exports model choice listing, platform model ref, tier maps, selection and option builders
 * [POS]: assistant model discovery/selection layer; includes enabled custom providers alongside static providers with saved keys
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 *
 * Assistant models — which models an assistant may offer (every provider with a saved key, DESIGN
 *
 * Assistant models — which models an assistant may offer (every provider with a saved key, DESIGN
 *  * owner decision 4: providers may be mixed), the model a reply runs on (a manual choice, the
 *  * remembered choice, the default, or Auto per question) and the options shown in the selector.
 */
import { loadProviderConfigFile, resolveProviderRuntime } from "@/lib/ai/provider-config";
import {
  customProviderId,
  getAiProvider,
  isCustomProviderId,
  isTextModel,
  modelTier,
  modelTierInfo,
  pricingFromCache,
  toModelRef,
  usdPricingFor,
  type AiModelInfo,
  type UsdTokenPricing,
} from "@/lib/ai/providers";
import { customProviderPreset, listCustomProviderRecords } from "@/lib/ai/providers/custom";
import { db } from "@/lib/core/db";
import { ServiceError } from "@/lib/services/service-utils";
import { assistantPrice, estimateSenPerQuestion, platformCreditPrices, typicalReplyTokens } from "./billing";
import { fallbackDefaultModel, isChoiceAllowed } from "./profiles";
import { routeAutoModel, type AutoCandidate } from "./routing";
import { AUTO_MODEL, type AdminModelChoice, type AssistantModelOption, type AssistantProfile, type ModelChoice, type ModelRef, type ModelSelection, type ModelTier } from "./types";

/** A refused model choice (HTTP 400). */
export class ModelChoiceError extends ServiceError {}

type ProviderModelList = { providerId: string; providerLabel: string; connected: boolean; models: AiModelInfo[]; usdById: Record<string, UsdTokenPricing> };

function splitRef(ref: ModelRef): { providerId: string; model: string } {
  const separator = ref.indexOf(":");
  return { providerId: ref.slice(0, separator), model: ref.slice(separator + 1) };
}

/** Text models of every connected provider (static with a saved key, or enabled custom providers). */
async function providerModelLists(): Promise<ProviderModelList[]> {
  const [{ file }, customRecords] = await Promise.all([loadProviderConfigFile(), listCustomProviderRecords()]);
  const customById = new Map(customRecords.map((record) => [customProviderId(record.providerKey), record]));
  const lists: ProviderModelList[] = [];
  const seen = new Set<string>();
  const push = (
    providerId: string,
    entry: { apiKey?: string; modelsCache: { syncedAt: string | null; source: "api" | "static" | null; models: AiModelInfo[] }; connection: { status: string } },
    custom?: (typeof customRecords)[number],
  ) => {
    const preset = custom ? customProviderPreset(custom) : getAiProvider(providerId);
    if (!preset) return;
    if (custom) {
      if (!custom.isEnabled) return;
    } else if ((entry.apiKey ?? "").trim() === "") {
      return;
    }
    seen.add(providerId);
    const synced = entry.modelsCache.models.filter(isTextModel);
    lists.push({
      providerId,
      providerLabel: preset.vendor,
      connected: entry.connection.status === "connected",
      models: synced.length > 0 ? synced : preset.knownModels.filter(isTextModel),
      usdById: pricingFromCache({ ...entry.modelsCache, providerId }),
    });
  };
  for (const [providerId, entry] of Object.entries(file.providers)) {
    push(providerId, entry, isCustomProviderId(providerId) ? customById.get(providerId) : undefined);
  }
  for (const record of customRecords) {
    const providerId = customProviderId(record.providerKey);
    if (seen.has(providerId) || !record.isEnabled) continue;
    push(providerId, { modelsCache: { syncedAt: null, source: null, models: [] }, connection: { status: "not_connected" } }, record);
  }
  return lists;
}

function usdOf(list: ProviderModelList | undefined, model: string): UsdTokenPricing | null {
  return usdPricingFor(model, list?.usdById ?? null)?.pricing ?? null;
}

/** The platform model of Settings → AI provider ("provider:model"), or null before one is chosen. */
export async function platformModelRef(): Promise<ModelRef | null> {
  const { preset, providerSelected, selectedModel } = await resolveProviderRuntime();
  return providerSelected && selectedModel ? toModelRef(preset.id, selectedModel) : null;
}

/** Every model an admin can allow, with its tier, USD price and platform credit price. */
export async function listModelChoices(): Promise<AdminModelChoice[]> {
  const lists = await providerModelLists();
  const entries = lists.flatMap((list) => list.models.map((info) => ({ list, info, ref: toModelRef(list.providerId, info.id), usd: usdOf(list, info.id) })));
  const prices = await platformCreditPrices(entries.map(({ ref, usd }) => ({ ref, usd })));
  return entries.map(({ list, info, ref, usd }) => {
    const price = prices.get(ref);
    return {
      ref,
      providerId: list.providerId,
      providerLabel: list.providerLabel,
      model: info.id,
      connected: list.connected,
      tier: price?.tier ?? modelTier(info.id, usd),
      tierSource: modelTierInfo(info.id, usd).source,
      platformPriceSenPer1k: price?.senPer1k ?? 0,
      platformPriceSource: price?.source ?? "fast",
      platformPriceByTier: price?.byTier ?? { fast: 0, strong: 0 },
      usd,
    };
  });
}

/** Auto role of each allowed model: the admin's setting, else derived from the model id and USD price. */
export async function assistantModelTiers(profile: Pick<AssistantProfile, "models">): Promise<Map<ModelRef, ModelTier>> {
  const lists = await providerModelLists();
  return new Map(
    profile.models.map((model) => {
      const { providerId, model: id } = splitRef(model.ref);
      return [model.ref, model.tier ?? modelTier(id, usdOf(lists.find((list) => list.providerId === providerId), id))];
    }),
  );
}

export type ModelRequest = {
  /** the choice sent with the message (a model ref or "auto"); empty = use the remembered choice */
  requested?: string | null;
  /** the user's latest choice on this assistant (ChatSession.model of their latest chat) */
  preferred?: string | null;
  /** the user's message — Auto routes on it */
  message: string;
  /** the tier Auto used for the previous reply of this chat (meta.usage.auto.tier) */
  previousTier?: ModelTier | null;
};

/**
 * Pure model selection: an explicit choice must be allowed (else ModelChoiceError → 400); a
 * remembered choice that is no longer allowed falls back to the default; Auto routes per message.
 */
export function selectModel(profile: Pick<AssistantProfile, "models" | "defaultModel">, tiers: Map<ModelRef, ModelTier>, request: ModelRequest): ModelSelection {
  if (profile.models.length === 0) throw new ModelChoiceError("This assistant has no AI model. An administrator can add one on the Assistants page.", 503);
  const requested = request.requested?.trim() || null;
  if (requested && !isChoiceAllowed(profile, requested)) {
    throw new ModelChoiceError(requested === AUTO_MODEL ? "Auto is not available for this assistant" : `The model "${requested}" is not available for this assistant`);
  }
  const defaultChoice = isChoiceAllowed(profile, profile.defaultModel) ? profile.defaultModel : fallbackDefaultModel(profile.models);
  let choice: ModelChoice = defaultChoice;
  let fallback: ModelSelection["fallback"];
  if (requested) choice = requested;
  else if (request.preferred && isChoiceAllowed(profile, request.preferred)) choice = request.preferred;
  else fallback = request.preferred ? "model_not_allowed" : "no_preference";

  const tierOf = (ref: ModelRef): ModelTier => tiers.get(ref) ?? "fast";
  if (choice === AUTO_MODEL) {
    const candidates: AutoCandidate[] = profile.models.map((model) => ({ ref: model.ref, tier: tierOf(model.ref) }));
    const route = routeAutoModel(request.message, candidates, request.previousTier)!;
    return { requested: choice, model: route.model, auto: true, tier: route.tier, reasons: route.reasons, ...(fallback ? { fallback } : {}) };
  }
  return { requested: choice, model: choice, auto: false, tier: tierOf(choice), reasons: [], ...(fallback ? { fallback } : {}) };
}

/** The model a reply runs on (see selectModel), with the tiers looked up. */
export async function resolveModel(profile: AssistantProfile, request: ModelRequest): Promise<ModelSelection> {
  return selectModel(profile, await assistantModelTiers(profile), request);
}

/** The user's remembered choice on this assistant: the model of their latest chat (DESIGN D5). */
export async function preferredModelOf(userId: string, assistant: AssistantProfile["key"]): Promise<string | null> {
  const latest = await db.chatSession.findFirst({
    where: { userId, assistant, model: { not: null } },
    orderBy: { lastMessageAt: "desc" },
    select: { model: true },
  });
  return latest?.model ?? null;
}

/** The selector's options: each allowed model with its effective price and ≈ credits and tokens per question. */
export async function assistantModelOptions(profile: AssistantProfile): Promise<AssistantModelOption[]> {
  const tiers = await assistantModelTiers(profile);
  return Promise.all(
    profile.models.map(async (model) => {
      const [price, tokens] = await Promise.all([assistantPrice(profile, model.ref), typicalReplyTokens(profile.key, model.ref)]);
      return {
        ref: model.ref,
        label: model.label,
        ...(model.note ? { note: model.note } : {}),
        tier: tiers.get(model.ref) ?? price.tier,
        priceSenPer1k: price.senPer1k,
        estimateSen: estimateSenPerQuestion(tokens, price.senPer1k),
        estimateTokens: tokens,
      };
    }),
  );
}
