/**
 * [INPUT]: depends on Prisma AiModelCatalogue, static provider presets and client-safe model/capability helpers
 * [OUTPUT]: exports canonical catalog listing, runtime provider model state, discovery sync/upsert, admin control updates, runtime pricing/tier/availability lookups and provider cleanup
 * [POS]: server-only canonical model catalog service; runtime sync, assistants, Settings, pricing and /admin/ai/models all read/write model state through it
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 *
 * Conflict precedence:
 * 1. Admin controls (`isEnabled`, `isDefaultFast`, `isDefaultStrong`, `assignedRoles`) are preserved by discovery sync.
 * 2. Provider-discovered metadata/pricing wins; static preset `knownModels` only seed missing rows and fill missing pricing.
 * 3. Runtime lists use `isEnabled && isAvailable`; legacy per-provider cache is a fallback only when a provider has zero catalog rows.
 */
import { db } from "@/lib/core/db";
import type { AiModelCatalogue, Prisma } from "@prisma/client";
import {
  AI_PROVIDER_PRESETS,
  detectModelCapabilities,
  getAiProvider,
  type AiModelInfo,
  type AiProviderPreset,
  type ModelCapability,
  type ModelTier,
  type UsdTokenPricing,
} from "@/lib/ai/providers";

const VALID_CAPABILITIES: ModelCapability[] = ["text", "image", "video", "audio", "embedding"];
const VALID_ROLES = ["ADMIN", "AGENT", "USER"];

function clientOf(client?: Prisma.TransactionClient) {
  return client ?? db;
}

export type CatalogModel = {
  id: string;
  providerId: string;
  modelId: string;
  displayName: string;
  description: string | null;
  family: string | null;
  capabilities: ModelCapability[];
  capabilitiesJson: string;
  contextWindow: number | null;
  maxOutputTokens: number | null;
  promptPrice: number | null;
  completionPrice: number | null;
  currency: string;
  pricingSource: string;
  pricingUpdatedAt: string | null;
  isAvailable: boolean;
  isEnabled: boolean;
  isDefaultFast: boolean;
  isDefaultStrong: boolean;
  assignedRoles: string[];
  discoverySource: string;
  lastDiscoveredAt: string;
};

export type CatalogDiscoveryModel = {
  modelId: string;
  displayName?: string;
  description?: string | null;
  family?: string | null;
  capabilities?: ModelCapability[];
  capabilitiesJson?: string;
  contextWindow?: number | null;
  maxOutputTokens?: number | null;
  promptPrice?: number | null;
  completionPrice?: number | null;
  currency?: string;
  pricingSource?: string;
  pricingUpdatedAt?: string | null;
  isAvailable?: boolean;
};

export type ProviderCatalogState = {
  hasRows: boolean;
  models: AiModelInfo[];
  tierById: Record<string, ModelTier>;
  rolesById: Record<string, string[]>;
  blockedModelIds: string[];
  syncedAt: string | null;
  source: "api" | "static" | null;
};

export type CatalogModelPatch = {
  isEnabled?: boolean;
  isAvailable?: boolean;
  isDefaultFast?: boolean;
  isDefaultStrong?: boolean;
  assignedRoles?: string | null;
};

function parseCapabilities(raw: string, modelId: string): ModelCapability[] {
  try {
    const parsed = JSON.parse(raw || "[]") as unknown;
    if (Array.isArray(parsed)) {
      const caps = parsed.filter((value): value is ModelCapability => typeof value === "string" && VALID_CAPABILITIES.includes(value as ModelCapability));
      if (caps.length > 0) return VALID_CAPABILITIES.filter((cap) => caps.includes(cap));
    }
    if (parsed && typeof parsed === "object") {
      const record = parsed as Record<string, unknown>;
      if (Array.isArray(record.capabilities)) return parseCapabilities(JSON.stringify(record.capabilities), modelId);
      const caps: ModelCapability[] = [];
      if (record.text === true) caps.push("text");
      if (record.image === true) caps.push("image");
      if (record.video === true) caps.push("video");
      if (record.audio === true) caps.push("audio");
      if (record.embedding === true) caps.push("embedding");
      if (caps.length > 0) return VALID_CAPABILITIES.filter((cap) => caps.includes(cap));
    }
  } catch {
    // fall through to id detection
  }
  return detectModelCapabilities(modelId);
}

function serializeCapabilities(capabilities: ModelCapability[]): string {
  return JSON.stringify(VALID_CAPABILITIES.filter((cap) => capabilities.includes(cap)));
}

function parseAssignedRoles(raw: string | null): string[] {
  if (!raw) return [];
  return raw.split(",").map((role) => role.trim().toUpperCase()).filter((role) => VALID_ROLES.includes(role));
}

function rowToCatalog(row: AiModelCatalogue): CatalogModel {
  return {
    id: row.id,
    providerId: row.providerKey,
    modelId: row.modelId,
    displayName: row.displayName,
    description: row.description,
    family: row.family,
    capabilities: parseCapabilities(row.capabilitiesJson, row.modelId),
    capabilitiesJson: row.capabilitiesJson,
    contextWindow: row.contextWindow,
    maxOutputTokens: row.maxOutputTokens,
    promptPrice: row.inputPricePerM,
    completionPrice: row.outputPricePerM,
    currency: row.currency,
    pricingSource: row.pricingSource,
    pricingUpdatedAt: row.pricingUpdatedAt?.toISOString() ?? null,
    isAvailable: row.isAvailable,
    isEnabled: row.isEnabled,
    isDefaultFast: row.isDefaultFast,
    isDefaultStrong: row.isDefaultStrong,
    assignedRoles: parseAssignedRoles(row.assignedRoles),
    discoverySource: row.discoverySource,
    lastDiscoveredAt: row.lastDiscoveredAt.toISOString(),
  };
}

export function catalogModelToInfo(model: CatalogModel): AiModelInfo {
  return {
    id: model.modelId,
    ...(model.displayName && model.displayName !== model.modelId ? { label: model.displayName } : {}),
    ...(model.promptPrice !== null ? { promptPrice: model.promptPrice } : {}),
    ...(model.completionPrice !== null ? { completionPrice: model.completionPrice } : {}),
    capabilities: model.capabilities,
  };
}

export function catalogModelUsd(model: Pick<CatalogModel, "promptPrice" | "completionPrice">): UsdTokenPricing | null {
  if (typeof model.promptPrice !== "number" || typeof model.completionPrice !== "number") return null;
  return { prompt: model.promptPrice, completion: model.completionPrice };
}

export function catalogModelTier(model: Pick<CatalogModel, "isDefaultFast" | "isDefaultStrong">): ModelTier | null {
  if (model.isDefaultStrong) return "strong";
  if (model.isDefaultFast) return "fast";
  return null;
}

async function ensurePresetRowsFor(preset: AiProviderPreset, client?: Prisma.TransactionClient): Promise<void> {
  if (preset.knownModels.length === 0) return;
  const now = new Date();
  const data = preset.knownModels.map((model) => {
    const theCaps = model.capabilities ?? detectModelCapabilities(model.id);
    const hasPrice = typeof model.promptPrice === "number" && typeof model.completionPrice === "number";
    return {
      id: `static:${preset.id}:${model.id}`,
      providerKey: preset.id,
      modelId: model.id,
      displayName: model.label ?? model.id,
      capabilitiesJson: serializeCapabilities(theCaps),
      inputPricePerM: hasPrice ? model.promptPrice! : null,
      outputPricePerM: hasPrice ? model.completionPrice! : null,
      currency: "USD",
      pricingSource: hasPrice ? "static" : "unavailable",
      pricingUpdatedAt: hasPrice ? now : null,
      isAvailable: true,
      isEnabled: true,
      isDefaultFast: false,
      isDefaultStrong: false,
      discoverySource: "static_preset",
      lastDiscoveredAt: now,
      updatedAt: now,
    };
  });
  await clientOf(client).aiModelCatalogue.createMany({ data, skipDuplicates: true });
}

async function ensureAllPresetRows(client?: Prisma.TransactionClient): Promise<void> {
  for (const preset of AI_PROVIDER_PRESETS) await ensurePresetRowsFor(preset, client);
}

/** Catalog state for one provider; seeds static preset known models and marks disabled/unavailable rows as blocked. */
export async function getProviderCatalogState(
  providerId: string,
  preset: AiProviderPreset,
  client?: Prisma.TransactionClient,
): Promise<ProviderCatalogState> {
  const c = clientOf(client);
  await ensurePresetRowsFor(preset, client);
  const rows = await c.aiModelCatalogue.findMany({ where: { providerKey: providerId }, orderBy: { modelId: "asc" } });
  if (rows.length === 0) {
    return { hasRows: false, models: [], tierById: {}, rolesById: {}, blockedModelIds: [], syncedAt: null, source: null };
  }
  const models: AiModelInfo[] = [];
  const tierById: Record<string, ModelTier> = {};
  const rolesById: Record<string, string[]> = {};
  const blockedModelIds: string[] = [];
  let syncedAt: Date | null = null;
  let hasApiRow = false;
  for (const row of rows) {
    const model = rowToCatalog(row);
    if (!syncedAt || row.lastDiscoveredAt > syncedAt) syncedAt = row.lastDiscoveredAt;
    if (row.discoverySource !== "static_preset") hasApiRow = true;
    const tier = catalogModelTier(model);
    if (tier) tierById[model.modelId] = tier;
    if (model.assignedRoles.length > 0) rolesById[model.modelId] = model.assignedRoles;
    if (!model.isEnabled || !model.isAvailable) {
      blockedModelIds.push(model.modelId);
      continue;
    }
    models.push(catalogModelToInfo(model));
  }
  return {
    hasRows: true,
    models,
    tierById,
    rolesById,
    blockedModelIds,
    syncedAt: syncedAt?.toISOString() ?? null,
    source: hasApiRow ? "api" : "static",
  };
}

export type CatalogDiscoveryMeta = {
  source: string;
  discoveredAt?: string;
};

/** Upsert discovered models for one provider, preserving admin controls and marking missing models unavailable. */
export async function recordProviderDiscovery(
  providerId: string,
  models: CatalogDiscoveryModel[],
  meta: CatalogDiscoveryMeta,
  client?: Prisma.TransactionClient,
): Promise<number> {
  const work = async (c: Prisma.TransactionClient | typeof db): Promise<number> => {
    if (models.length === 0) return 0;
    const [existingRows, preset] = await Promise.all([
      c.aiModelCatalogue.findMany({ where: { providerKey: providerId } }),
      Promise.resolve(getAiProvider(providerId)),
    ]);
    const existingById = new Map(existingRows.map((row) => [row.modelId, row]));
    const knownById = new Map((preset?.knownModels ?? []).map((model) => [model.id, model]));
    const discoveredAt = meta.discoveredAt ? new Date(meta.discoveredAt) : new Date();
    const validDate = Number.isNaN(discoveredAt.getTime()) ? new Date() : discoveredAt;
    const seenIds: string[] = [];
    let count = 0;
    for (const input of models) {
      const modelId = input.modelId.trim();
      if (!modelId) continue;
      seenIds.push(modelId);
      const existing = existingById.get(modelId);
      const known = knownById.get(modelId);
      const hasDiscoveryPrice = typeof input.promptPrice === "number" && typeof input.completionPrice === "number";
      const fallbackHasPrice = typeof known?.promptPrice === "number" && typeof known?.completionPrice === "number";
      const promptPrice = hasDiscoveryPrice ? input.promptPrice! : existing?.inputPricePerM ?? (fallbackHasPrice ? known!.promptPrice! : null);
      const completionPrice = hasDiscoveryPrice ? input.completionPrice! : existing?.outputPricePerM ?? (fallbackHasPrice ? known!.completionPrice! : null);
      const pricingSource = hasDiscoveryPrice
        ? (input.pricingSource ?? "synced")
        : existing?.inputPricePerM !== null && existing?.inputPricePerM !== undefined
          ? existing.pricingSource
          : fallbackHasPrice
            ? "static"
            : (input.pricingSource ?? "unavailable");
      const pricingUpdatedAt = hasDiscoveryPrice
        ? validDate
        : existing?.pricingUpdatedAt ?? (input.pricingUpdatedAt ? new Date(input.pricingUpdatedAt) : null);
      const capabilities = input.capabilities ?? parseCapabilities(input.capabilitiesJson ?? "[]", modelId);
      const capabilitiesJson = input.capabilitiesJson ?? serializeCapabilities(capabilities);
      const metadata = {
        displayName: input.displayName ?? existing?.displayName ?? modelId,
        description: input.description ?? existing?.description ?? null,
        family: input.family ?? existing?.family ?? modelId.split("/").pop()?.split("-")[0] ?? null,
        capabilitiesJson,
        contextWindow: input.contextWindow ?? existing?.contextWindow ?? null,
        maxOutputTokens: input.maxOutputTokens ?? existing?.maxOutputTokens ?? null,
        inputPricePerM: promptPrice,
        outputPricePerM: completionPrice,
        currency: input.currency ?? existing?.currency ?? "USD",
        pricingSource,
        pricingUpdatedAt,
        isAvailable: input.isAvailable ?? true,
        discoverySource: meta.source,
        lastDiscoveredAt: validDate,
      };
      if (existing) {
        await c.aiModelCatalogue.update({ where: { id: existing.id }, data: metadata });
      } else {
        await c.aiModelCatalogue.create({
          data: {
            providerKey: providerId,
            modelId,
            isEnabled: metadata.isAvailable,
            isDefaultFast: false,
            isDefaultStrong: false,
            ...metadata,
          },
        });
      }
      count += 1;
    }
    if (seenIds.length > 0) {
      await c.aiModelCatalogue.updateMany({
        where: { providerKey: providerId, modelId: { notIn: seenIds } },
        data: { isAvailable: false },
      });
    }
    return count;
  };
  return client ? work(client) : db.$transaction((tx) => work(tx));
}

/** Ensure the manually selected model exists as a catalog row (manual custom providers have no discovery cache). */
export async function ensureSelectedCatalogModel(
  providerId: string,
  modelId: string,
  client?: Prisma.TransactionClient,
): Promise<void> {
  const id = modelId.trim();
  if (!id) return;
  const now = new Date();
  const preset = getAiProvider(providerId);
  const known = preset?.knownModels.find((model) => model.id === id);
  const capabilities = known?.capabilities ?? detectModelCapabilities(id);
  const hasPrice = typeof known?.promptPrice === "number" && typeof known?.completionPrice === "number";
  await clientOf(client).aiModelCatalogue.createMany({
    data: [{
      id: `selected:${providerId}:${id}`,
      providerKey: providerId,
      modelId: id,
      displayName: known?.label ?? id,
      capabilitiesJson: serializeCapabilities(capabilities),
      inputPricePerM: hasPrice ? known!.promptPrice! : null,
      outputPricePerM: hasPrice ? known!.completionPrice! : null,
      currency: "USD",
      pricingSource: hasPrice ? "static" : "unavailable",
      pricingUpdatedAt: hasPrice ? now : null,
      isAvailable: true,
      isEnabled: true,
      isDefaultFast: false,
      isDefaultStrong: false,
      discoverySource: "selected_model",
      lastDiscoveredAt: now,
      updatedAt: now,
    }],
    skipDuplicates: true,
  });
}

/** Canonical admin catalog list: static preset seeds plus all discovered/configured provider rows. */
export async function listCatalogModels(client?: Prisma.TransactionClient): Promise<CatalogModel[]> {
  await ensureAllPresetRows(client);
  const rows = await clientOf(client).aiModelCatalogue.findMany({
    orderBy: [{ providerKey: "asc" }, { displayName: "asc" }],
  });
  return rows.map(rowToCatalog);
}

/** Update admin-owned catalog controls; setting one default role clears it from other rows. */
export async function updateCatalogModelById(
  id: string,
  patch: CatalogModelPatch,
  client?: Prisma.TransactionClient,
): Promise<CatalogModel | null> {
  const work = async (c: Prisma.TransactionClient | typeof db): Promise<CatalogModel | null> => {
    const existing = await c.aiModelCatalogue.findUnique({ where: { id } });
    if (!existing) return null;
    const data: Record<string, unknown> = {};
    if (typeof patch.isEnabled === "boolean") data.isEnabled = patch.isEnabled;
    if (typeof patch.isAvailable === "boolean") data.isAvailable = patch.isAvailable;
    if (typeof patch.isDefaultFast === "boolean") data.isDefaultFast = patch.isDefaultFast;
    if (typeof patch.isDefaultStrong === "boolean") data.isDefaultStrong = patch.isDefaultStrong;
    if (patch.assignedRoles !== undefined) {
      const roles = typeof patch.assignedRoles === "string"
        ? patch.assignedRoles.split(",").map((role) => role.trim().toUpperCase()).filter((role) => VALID_ROLES.includes(role))
        : [];
      data.assignedRoles = roles.length ? [...new Set(roles)].join(",") : null;
    }
    if (Object.keys(data).length === 0) throw new Error("No supported field supplied");
    if (data.isDefaultFast === true) {
      await c.aiModelCatalogue.updateMany({ where: { id: { not: id }, isDefaultFast: true }, data: { isDefaultFast: false } });
    }
    if (data.isDefaultStrong === true) {
      await c.aiModelCatalogue.updateMany({ where: { id: { not: id }, isDefaultStrong: true }, data: { isDefaultStrong: false } });
    }
    const updated = await c.aiModelCatalogue.update({ where: { id }, data });
    return rowToCatalog(updated);
  };
  return client ? work(client) : db.$transaction((tx) => work(tx));
}

/** Runtime lookup for pricing and tier fallback; null when the model has no catalog row. */
export async function getCatalogModelRuntime(
  providerId: string,
  modelId: string,
): Promise<{ usd: UsdTokenPricing | null; tier: ModelTier | null; isEnabled: boolean; isAvailable: boolean } | null> {
  const row = await db.aiModelCatalogue.findUnique({
    where: { providerKey_modelId: { providerKey: providerId, modelId } },
  });
  if (!row) return null;
  const model = rowToCatalog(row);
  return { usd: catalogModelUsd(model), tier: catalogModelTier(model), isEnabled: model.isEnabled, isAvailable: model.isAvailable };
}

/** Runtime availability gate: catalog row absent means a manually entered model stays allowed. */
export async function isCatalogModelAllowed(providerId: string, modelId: string): Promise<boolean> {
  const row = await getCatalogModelRuntime(providerId, modelId);
  return !row || (row.isEnabled && row.isAvailable);
}

/** Remove catalog rows for a deleted custom provider. */
export async function deleteProviderCatalog(providerId: string, client?: Prisma.TransactionClient): Promise<void> {
  await clientOf(client).aiModelCatalogue.deleteMany({ where: { providerKey: providerId } });
}
