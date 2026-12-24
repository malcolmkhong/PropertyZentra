/**
 * [INPUT]: depends on Cloudflare Workers AI discovery adapter and canonical model catalog service
 * [OUTPUT]: exports syncModelCatalogue(), syncDiscoveredModels() and model catalogue admin view types
 * [POS]: compatibility wrapper around model-catalog for /admin/ai/models and Cloudflare model discovery sync
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */
import { listCatalogModels, recordProviderDiscovery } from "@/lib/ai/model-catalog";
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

export async function listModelCatalogue(): Promise<ModelCatalogueRow[]> {
  const models = await listCatalogModels();
  return models.map((model) => ({
    id: model.id,
    providerKey: model.providerId,
    modelId: model.modelId,
    displayName: model.displayName,
    capabilitiesJson: model.capabilitiesJson,
    contextWindow: model.contextWindow,
    inputPricePerM: model.promptPrice,
    outputPricePerM: model.completionPrice,
    currency: model.currency,
    pricingSource: model.pricingSource,
    pricingUpdatedAt: model.pricingUpdatedAt,
    isAvailable: model.isAvailable,
    isEnabled: model.isEnabled,
    isDefaultFast: model.isDefaultFast,
    isDefaultStrong: model.isDefaultStrong,
    assignedRoles: model.assignedRoles.length ? model.assignedRoles.join(",") : null,
    lastDiscoveredAt: model.lastDiscoveredAt,
  }));
}

/** Sync catalogue rows from a discovery result (used by tests and Cloudflare dashboard sync). */
export async function syncDiscoveredModels(models: DiscoveredModel[]): Promise<{ synced: number; error?: string }> {
  try {
    const byProvider = new Map<string, DiscoveredModel[]>();
    for (const model of models) {
      const list = byProvider.get(model.providerKey) ?? [];
      list.push(model);
      byProvider.set(model.providerKey, list);
    }
    let synced = 0;
    for (const [providerId, list] of byProvider) {
      synced += await recordProviderDiscovery(
        providerId,
        list.map((model) => ({
          modelId: model.modelId,
          displayName: model.displayName,
          description: model.description,
          family: model.family,
          capabilitiesJson: model.capabilitiesJson,
          contextWindow: model.contextWindow,
          maxOutputTokens: model.maxOutputTokens,
          promptPrice: model.inputPricePerM,
          completionPrice: model.outputPricePerM,
          currency: model.currency,
          pricingSource: model.pricingSource,
          pricingUpdatedAt: model.pricingUpdatedAt,
          isAvailable: model.isAvailable,
        })),
        { source: list[0]?.discoverySource ?? "cf_api" },
      );
    }
    return { synced };
  } catch (error) {
    return { synced: 0, error: error instanceof Error ? error.message : "Catalogue sync failed" };
  }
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

export { normalizeCloudflareModel };
export type { CloudflareModel };
