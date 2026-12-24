/**
 * [INPUT]: depends on custom provider records, provider-config store, credential store and config lock
 * [OUTPUT]: exports list/get/create/update/delete custom provider views for admin API/UI and runtime config
 * [POS]: application service for dynamic providers; writes AiCustomProvider metadata and provider config/credentials inside one locked transaction
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */
import { auditLog } from "@/lib/core/audit";
import {
  applyProviderPatch,
  getEntry,
  loadProviderConfigFile,
  persistProviderConfigFile,
  removeProviderConfigEntry,
  sanitizeEntry,
  setConnection,
  type ProviderConfigFile,
} from "@/lib/ai/provider-config";
import {
  createCustomProviderRecord,
  customProviderPreset,
  deleteCustomProviderRecord,
  getCustomProviderRecordById,
  listCustomProviderRecords,
  sanitizeCustomProvider,
  updateCustomProviderRecord,
  type CustomProviderInput,
  type CustomProviderRecord,
} from "@/lib/ai/providers/custom";
import { customProviderId } from "@/lib/ai/providers";
import { deleteProviderCatalog, getProviderCatalogState } from "@/lib/ai/model-catalog";
import { validatePublicHttpsUrlWithDns } from "@/lib/ai/url-safety";
import { withProviderConfigLock } from "@/lib/ai/provider-config-lock";
import { getProviderCredentialRecord, getProviderCredentialsMap } from "@/lib/ai/provider-credentials";
import type { ServiceActor } from "./service-utils";

export type CustomProviderView = ReturnType<typeof sanitizeCustomProvider> &
  Pick<ReturnType<typeof sanitizeEntry>, "baseUrl" | "selectedModel" | "modelsCache" | "connection">;

async function credentialKey(providerId: string): Promise<string | null> {
  const record = await getProviderCredentialRecord(providerId);
  return record?.encryptedKey ?? null;
}

function viewOf(record: CustomProviderRecord, file: ProviderConfigFile, encryptedKey: string | null = null): CustomProviderView {
  const providerId = customProviderId(record.providerKey);
  const entry = file.providers[providerId];
  const fallback = {
    apiKey: "",
    baseUrl: "",
    selectedModel: "",
    modelsCache: { syncedAt: null, source: null, models: [] },
    connection: { status: "not_connected", checkedAt: null, message: null },
  };
  const current = entry ?? fallback;
  return {
    ...sanitizeCustomProvider(record, encryptedKey),
    baseUrl: current.baseUrl,
    selectedModel: current.selectedModel,
    modelsCache: current.modelsCache,
    connection: current.connection,
  };
}

async function validateBaseUrl(value: unknown): Promise<string> {
  try {
    return await validatePublicHttpsUrlWithDns(value, "baseUrl");
  } catch (e) {
    throw new Error(e instanceof Error ? e.message.replace("must be a https URL", "is required and must be a public https URL") : "baseUrl is invalid");
  }
}

async function applyCatalogModels(view: CustomProviderView, record: CustomProviderRecord): Promise<CustomProviderView> {
  const preset = customProviderPreset(record);
  const catalog = await getProviderCatalogState(view.providerId, preset);
  if (!catalog.hasRows) return view;
  return {
    ...view,
    modelsCache: { syncedAt: catalog.syncedAt, source: catalog.source, models: catalog.models },
  };
}

function selectedModelOf(input: CustomProviderInput): string | undefined {
  if (!("selectedModel" in input)) return undefined;
  const raw = (input as CustomProviderInput & { selectedModel?: unknown }).selectedModel;
  if (raw === undefined) return undefined;
  const value = String(raw ?? "").trim();
  if (value.length > 200) throw new Error("selectedModel must be at most 200 characters");
  return value;
}

export async function listCustomProviders(): Promise<CustomProviderView[]> {
  const [{ file }, records, credentials] = await Promise.all([
    loadProviderConfigFile(),
    listCustomProviderRecords(),
    getProviderCredentialsMap(),
  ]);
  return Promise.all(
    records.map(async (record) => {
      const view = viewOf(record, file, credentials.get(customProviderId(record.providerKey))?.encryptedKey ?? null);
      return applyCatalogModels(view, record);
    }),
  );
}

export async function getCustomProviderView(id: string): Promise<CustomProviderView | null> {
  const record = await getCustomProviderRecordById(id);
  if (!record) return null;
  const [{ file }, encryptedKey] = await Promise.all([
    loadProviderConfigFile(),
    credentialKey(customProviderId(record.providerKey)),
  ]);
  return applyCatalogModels(viewOf(record, file, encryptedKey), record);
}

export async function createCustomProvider(
  input: CustomProviderInput & { baseUrl?: unknown; selectedModel?: unknown },
  actor: ServiceActor,
): Promise<CustomProviderView> {
  const baseUrl = await validateBaseUrl(input.baseUrl);
  const selectedModel = selectedModelOf(input) ?? "";
  const apiKey = typeof input.apiKey === "string" ? input.apiKey.trim() : "";
  if (apiKey.length > 500) throw new Error("apiKey must be at most 500 characters");
  const result = await withProviderConfigLock(async (tx) => {
    const record = await createCustomProviderRecord(input, tx);
    const providerId = customProviderId(record.providerKey);
    const { file } = await loadProviderConfigFile(tx);
    const { entry } = getEntry(file, providerId);
    entry.baseUrl = baseUrl;
    entry.selectedModel = selectedModel;
    entry.apiKey = apiKey;
    setConnection(entry, "not_connected", "Custom provider created — fetch models or test connection.");
    await persistProviderConfigFile(file, tx);
    await auditLog({
      source: "admin",
      action: "ai_custom_provider_create",
      message: `Custom AI provider "${record.displayName}" created by ${actor.name}`,
      meta: { providerId, providerKey: record.providerKey, apiType: record.apiType, hasKey: Boolean(apiKey) },
    });
    return { record, file, providerId };
  });
  const encryptedKey = (await getProviderCredentialRecord(result.providerId))?.encryptedKey ?? null;
  return applyCatalogModels(viewOf(result.record, result.file, encryptedKey), result.record);
}

export async function updateCustomProvider(
  id: string,
  input: CustomProviderInput & { baseUrl?: unknown; selectedModel?: unknown },
  actor: ServiceActor,
): Promise<CustomProviderView> {
  const result = await withProviderConfigLock(async (tx) => {
    const existing = await getCustomProviderRecordById(id, tx);
    if (!existing) throw new Error("Custom provider not found");
    const providerId = customProviderId(existing.providerKey);
    const { file } = await loadProviderConfigFile(tx);
    const { entry } = getEntry(file, providerId);
    const patch: { baseUrl?: string; selectedModel?: string } = {};
    if (input.baseUrl !== undefined) patch.baseUrl = await validateBaseUrl(input.baseUrl);
    const selectedModel = selectedModelOf(input);
    if (selectedModel !== undefined) patch.selectedModel = selectedModel;
    const updates = Object.keys(patch).length > 0 ? applyProviderPatch(entry, patch) : [];
    const apiKeyProvided = typeof input.apiKey === "string";
    const apiKey = typeof input.apiKey === "string" ? input.apiKey.trim() : "";
    if (apiKey.length > 500) throw new Error("apiKey must be at most 500 characters");
    const record = await updateCustomProviderRecord(id, input, tx);
    if (input.removeApiKey === true) entry.apiKey = "";
    else if (apiKeyProvided) entry.apiKey = apiKey;
    if (input.removeApiKey === true || apiKeyProvided) {
      setConnection(entry, "not_connected", "Custom provider credentials changed — fetch models or test connection.");
    }
    if (updates.some((u) => u.field === "baseUrl")) {
      entry.modelsCache = { syncedAt: null, source: null, models: [] };
      setConnection(entry, "not_connected", "Custom provider endpoint changed — fetch models or test connection.");
    }
    await persistProviderConfigFile(file, tx);
    await auditLog({
      source: "admin",
      action: "ai_custom_provider_update",
      message: `Custom AI provider "${record.displayName}" updated by ${actor.name}`,
      meta: { id, providerId, fields: [...updates.map((u) => u.field), ...(apiKeyProvided || input.removeApiKey === true ? ["apiKey"] : [])] },
    });
    return { record, file, providerId };
  });
  const encryptedKey = (await getProviderCredentialRecord(result.providerId))?.encryptedKey ?? null;
  return applyCatalogModels(viewOf(result.record, result.file, encryptedKey), result.record);
}

export async function deleteCustomProvider(id: string, actor: ServiceActor): Promise<void> {
  await withProviderConfigLock(async (tx) => {
    const record = await getCustomProviderRecordById(id, tx);
    if (!record) throw new Error("Custom provider not found");
    const providerId = customProviderId(record.providerKey);
    await deleteCustomProviderRecord(id, tx);
    await deleteProviderCatalog(providerId, tx);
    await removeProviderConfigEntry(providerId, tx);
    await auditLog({
      source: "admin",
      action: "ai_custom_provider_delete",
      message: `Custom AI provider "${record.displayName}" deleted by ${actor.name}`,
      meta: { id, providerId },
    });
  });
}
