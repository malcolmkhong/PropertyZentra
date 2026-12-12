/**
 * [INPUT]: depends on Cloudflare Workers AI discovery adapter
 * [OUTPUT]: exports syncModelCatalogue() and model catalogue view types
 * [POS]: database sync service for /admin/ai/models; preserves admin assignment flags
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */
import { db } from "@/lib/core/db";
import { discoverCloudflareModels, normalizeCloudflareModel, type CloudflareModel, type DiscoveredModel } from "./cloudflare-workers-ai";

export type ModelCatalogueRow = {
  id: string;
  providerKey: string;
  modelId: string;
  displayName: string;
  capabilitiesJson: string;
  contextWindow: number | null;
  inputPricePerM: number | null;
  outputPricePerM: number | null;
  currency: string;
  pricingSource: string;
  pricingUpdatedAt: string | null;
  isAvailable: boolean;
  isEnabled: boolean;
  isDefaultFast: boolean;
  isDefaultStrong: boolean;
  assignedRoles: string | null;
  lastDiscoveredAt: string;
};

function date(value: Date | null): string | null {
  return value ? value.toISOString() : null;
}

export async function listModelCatalogue(): Promise<ModelCatalogueRow[]> {
  const store = (db as unknown as { aiModelCatalogue?: any }).aiModelCatalogue;
  if (!store) return [];
  const rows = await store.findMany({ orderBy: [{ providerKey: "asc" }, { displayName: "asc" }] });
  return rows.map((row: any) => ({
    id: row.id,
    providerKey: row.providerKey,
    modelId: row.modelId,
    displayName: row.displayName,
    capabilitiesJson: row.capabilitiesJson,
    contextWindow: row.contextWindow,
    inputPricePerM: row.inputPricePerM,
    outputPricePerM: row.outputPricePerM,
    currency: row.currency,
    pricingSource: row.pricingSource,
    pricingUpdatedAt: date(row.pricingUpdatedAt),
    isAvailable: row.isAvailable,
    isEnabled: row.isEnabled,
    isDefaultFast: row.isDefaultFast,
    isDefaultStrong: row.isDefaultStrong,
    assignedRoles: row.assignedRoles,
    lastDiscoveredAt: row.lastDiscoveredAt.toISOString(),
  }));
}

/** Sync local catalogue rows from any supplied discovery result (used by tests and custom providers). */
export async function syncDiscoveredModels(models: DiscoveredModel[]): Promise<{ synced: number; error?: string }> {
  const store = (db as unknown as { aiModelCatalogue?: any }).aiModelCatalogue;
  if (!store) return { synced: 0, error: "AI model catalogue table is not available in this database" };
  for (const model of models) {
    await store.upsert({
      where: { providerKey_modelId: { providerKey: model.providerKey, modelId: model.modelId } },
      create: { ...model, lastDiscoveredAt: new Date(), isEnabled: model.isAvailable },
      update: {
        displayName: model.displayName,
        description: model.description,
        family: model.family,
        capabilitiesJson: model.capabilitiesJson,
        contextWindow: model.contextWindow,
        maxOutputTokens: model.maxOutputTokens,
        inputPricePerM: model.inputPricePerM,
        outputPricePerM: model.outputPricePerM,
        currency: model.currency,
        pricingSource: model.pricingSource,
        pricingUpdatedAt: model.pricingUpdatedAt ? new Date(model.pricingUpdatedAt) : null,
        isAvailable: model.isAvailable,
        discoverySource: model.discoverySource,
        lastDiscoveredAt: new Date(),
      },
    });
  }
  return { synced: models.length };
}

export async function syncModelCatalogue(): Promise<{ synced: number; error?: string }> {
  let models: DiscoveredModel[];
  try {
    models = await discoverCloudflareModels();
  } catch (error) {
    return { synced: 0, error: error instanceof Error ? error.message : "Model discovery failed" };
  }
  return syncDiscoveredModels(models);
}
