/**
 * [INPUT]: depends on provider config store, custom provider records, provider presets and assistant profile helpers
 * [OUTPUT]: exports model choice listing, platform model ref, tier maps, selection and option builders
 * [POS]: assistant model discovery/selection layer; includes enabled custom providers alongside static providers with saved keys
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 *
 * Providers may be mixed. Model choices are `provider:model` refs; Auto routing
 * uses each model's admin-set or derived tier.
 */
import { loadProviderConfigFile, resolveProviderRuntime } from "@/lib/ai/provider-config";
import { getProviderCatalogState } from "@/lib/ai/model-catalog";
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
export class ModelChoiceError extends ServiceError {
  constructor(message: string, status = 400) { super(message, status, { component: "ai:provider" }); }
}

type ProviderModelList = {
  providerId: string;
  providerLabel: string;
  connected: boolean;
  models: AiModelInfo[];
  usdById: Record<string, UsdTokenPricing>;
  tierById: Record<string, ModelTier>;
  rolesById: Record<string, string[]>;
};

function splitRef(ref: ModelRef): { providerId: string; model: string } {
  const separator = ref.indexOf(":");
  return { providerId: ref.slice(0, separator), model: ref.slice(separator + 1) };
}

/** Text models of every connected provider (static with a saved key, or enabled custom providers), read from the canonical catalog. */
async function providerModelLists(): Promise<ProviderModelList[]> {
  const [{ file }, customRecords] = await Promise.all([loadProviderConfigFile(), listCustomProviderRecords()]);
  const customById = new Map(customRecords.map((record) => [customProviderId(record.providerKey), record]));
  const lists: ProviderModelList[] = [];
  const seen = new Set<string>();
  const push = async (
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
    const catalog = await getProviderCatalogState(providerId, preset);
    const fallbackSynced = entry.modelsCache.models.filter(isTextModel);
    const models = catalog.hasRows
      ? catalog.models.filter(isTextModel)
      : (fallbackSynced.length > 0 ? fallbackSynced : preset.knownModels.filter(isTextModel));
    lists.push({
      providerId,
      providerLabel: preset.vendor,
      connected: entry.connection.status === "connected",
      models,
      usdById: pricingFromCache({ syncedAt: entry.modelsCache.syncedAt, source: entry.modelsCache.source, providerId, models }),
      tierById: catalog.tierById,
      rolesById: catalog.rolesById,
    });
  };
  for (const [providerId, entry] of Object.entries(file.providers)) {
    await push(providerId, entry, isCustomProviderId(providerId) ? customById.get(providerId) : undefined);
  }
  for (const record of customRecords) {
    const providerId = customProviderId(record.providerKey);
    if (seen.has(providerId) || !record.isEnabled) continue;
    await push(
      providerId,
      { modelsCache: { syncedAt: null, source: null, models: [] }, connection: { status: "not_connected" } },
      record,
    );
  }
  return lists;
}

function usdOf(list: ProviderModelList | undefined, model: string): UsdTokenPricing | null {
  return usdPricingFor(model, list?.usdById ?? null)?.pricing ?? null;
}

function roleAllows(list: ProviderModelList, modelId: string, role: string | undefined): boolean {
  if (!role) return true;
  const roles = list.rolesById[modelId];
  if (!roles || roles.length === 0) return true;
  return roles.includes(role.toUpperCase());
}

function tiersForModels(
  models: AssistantProfile["models"],
  lists: ProviderModelList[],
): Map<ModelRef, ModelTier> {
  return new Map(
    models.map((model) => {
      const { providerId, model: id } = splitRef(model.ref);
      const list = lists.find((item) => item.providerId === providerId);
      return [model.ref, model.tier ?? list?.tierById[id] ?? modelTier(id, usdOf(list, id))];
    }),
  );
}

/** The platform model of Settings → AI provider ("provider:model"), or null before one is chosen. */
export async function platformModelRef(): Promise<ModelRef | null> {
  const { preset, providerSelected, selectedModel } = await resolveProviderRuntime();
  return providerSelected && selectedModel ? toModelRef(preset.id, selectedModel) : null;
}

/** Every model an admin or role can allow, with its tier, USD price and platform credit price. */
export async function listModelChoices(role?: string): Promise<AdminModelChoice[]> {
  const lists = await providerModelLists();
  const entries = lists.flatMap((list) =>
    list.models
      .filter((info) => roleAllows(list, info.id, role))
      .map((info) => ({
        list,
        info,
        ref: toModelRef(list.providerId, info.id),
        usd: usdOf(list, info.id),
        catalogTier: list.tierById[info.id] ?? null,
      })),
  );
  const prices = await platformCreditPrices(entries.map(({ ref, usd, catalogTier }) => ({ ref, usd, tier: catalogTier ?? undefined })));
  return entries.map(({ list, info, ref, usd, catalogTier }) => {
    const price = prices.get(ref);
    const derived = modelTierInfo(info.id, usd);
    return {
      ref,
      providerId: list.providerId,
      providerLabel: list.providerLabel,
      model: info.id,
      connected: list.connected,
      tier: price?.tier ?? catalogTier ?? modelTier(info.id, usd),
      tierSource: catalogTier ? "catalog" : derived.source,
      platformPriceSenPer1k: price?.senPer1k ?? 0,
      platformPriceSource: price?.source ?? "fast",
      platformPriceByTier: price?.byTier ?? { fast: 0, strong: 0 },
      usd,
    };
  });
}

/** Auto role of each allowed model: the assistant's setting, else the catalog default role, else derived from the model id and USD price. */
export async function assistantModelTiers(profile: Pick<AssistantProfile, "models">): Promise<Map<ModelRef, ModelTier>> {
  return tiersForModels(profile.models, await providerModelLists());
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

/** The model a reply runs on (see selectModel), with the tiers and role assignments looked up. */
export async function resolveModel(profile: AssistantProfile, request: ModelRequest, role?: string): Promise<ModelSelection> {
  const lists = await providerModelLists();
  const models = role
    ? profile.models.filter((model) => {
        const { providerId, model: id } = splitRef(model.ref);
        const list = lists.find((item) => item.providerId === providerId);
        return !list || roleAllows(list, id, role);
      })
    : profile.models;
  if (models.length === 0) throw new ModelChoiceError("No AI model is assigned to your role for this assistant.", 403);
  return selectModel({ ...profile, models }, tiersForModels(models, lists), request);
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
export async function assistantModelOptions(profile: AssistantProfile, role?: string): Promise<AssistantModelOption[]> {
  const lists = await providerModelLists();
  const models = role
    ? profile.models.filter((model) => {
        const { providerId, model: id } = splitRef(model.ref);
        const list = lists.find((item) => item.providerId === providerId);
        return list ? roleAllows(list, id, role) : true;
      })
    : profile.models;
  const tiers = tiersForModels(models, lists);
  return Promise.all(
    models.map(async (model) => {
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
