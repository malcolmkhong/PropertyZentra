/**
 * [INPUT]: depends on custom provider records, provider-config store, Prisma/audit helpers
 * [OUTPUT]: exports list/get/create/update/delete custom provider views for admin API/UI and runtime config
 * [POS]: application service for dynamic providers; keeps AiCustomProvider credentials encrypted and provider config cache per provider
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
  deleteCustomProviderRecord,
  getCustomProviderRecordById,
  listCustomProviderRecords,
  sanitizeCustomProvider,
  updateCustomProviderRecord,
  type CustomProviderInput,
  type CustomProviderRecord,
} from "@/lib/ai/providers/custom";
import { customProviderId } from "@/lib/ai/providers";
import type { ServiceActor } from "./service-utils";

export type CustomProviderView = ReturnType<typeof sanitizeCustomProvider> &
  Pick<ReturnType<typeof sanitizeEntry>, "baseUrl" | "selectedModel" | "modelsCache" | "connection">;

function viewOf(record: CustomProviderRecord, file: ProviderConfigFile): CustomProviderView {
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
    ...sanitizeCustomProvider(record),
    baseUrl: current.baseUrl,
    selectedModel: current.selectedModel,
    modelsCache: current.modelsCache,
    connection: current.connection,
  };
}

function validateBaseUrl(value: unknown): string {
  const url = String(value ?? "").trim().replace(/\/+$/, "");
  if (!/^https:\/\/\S+$/i.test(url) || url.length > 500) throw new Error("baseUrl is required and must be a https URL (max 500 characters)");
  return url;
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
  const { file } = await loadProviderConfigFile();
  const records = await listCustomProviderRecords();
  return records.map((record) => viewOf(record, file));
}

export async function getCustomProviderView(id: string): Promise<CustomProviderView | null> {
  const record = await getCustomProviderRecordById(id);
  if (!record) return null;
  const { file } = await loadProviderConfigFile();
  return viewOf(record, file);
}

export async function createCustomProvider(
  input: CustomProviderInput & { baseUrl?: unknown; selectedModel?: unknown },
  actor: ServiceActor,
): Promise<CustomProviderView> {
  const baseUrl = validateBaseUrl(input.baseUrl);
  const selectedModel = selectedModelOf(input) ?? "";
  const record = await createCustomProviderRecord(input);
  const providerId = customProviderId(record.providerKey);
  const { file } = await loadProviderConfigFile();
  const { entry } = getEntry(file, providerId);
  entry.baseUrl = baseUrl;
  entry.selectedModel = selectedModel;
  setConnection(entry, "not_connected", "Custom provider created — fetch models or test connection.");
  await persistProviderConfigFile(file);
  await auditLog({
    source: "admin",
    action: "ai_custom_provider_create",
    message: `Custom AI provider "${record.displayName}" created by ${actor.name}`,
    meta: { providerId, providerKey: record.providerKey, apiType: record.apiType, hasKey: Boolean(record.encryptedApiKey) },
  });
  return viewOf(record, file);
}

export async function updateCustomProvider(
  id: string,
  input: CustomProviderInput & { baseUrl?: unknown; selectedModel?: unknown },
  actor: ServiceActor,
): Promise<CustomProviderView> {
  const existing = await getCustomProviderRecordById(id);
  if (!existing) throw new Error("Custom provider not found");
  const providerId = customProviderId(existing.providerKey);
  const { file } = await loadProviderConfigFile();
  const { entry } = getEntry(file, providerId);
  const patch: { baseUrl?: string; selectedModel?: string; apiKey?: string } = {};
  if (input.baseUrl !== undefined) patch.baseUrl = validateBaseUrl(input.baseUrl);
  const selectedModel = selectedModelOf(input);
  if (selectedModel !== undefined) patch.selectedModel = selectedModel;
  const updates = Object.keys(patch).length > 0 ? applyProviderPatch(entry, patch) : [];
  if (input.apiKey !== undefined && typeof input.apiKey === "string" && input.apiKey.trim().length > 500) {
    throw new Error("apiKey must be at most 500 characters");
  }
  const record = await updateCustomProviderRecord(id, input);
  if (input.removeApiKey === true || (typeof input.apiKey === "string" && input.apiKey.trim() !== "")) {
    setConnection(entry, "not_connected", "Custom provider credentials changed — fetch models or test connection.");
  }
  if (updates.some((u) => u.field === "baseUrl" || u.field === "apiKey")) {
    entry.modelsCache = { syncedAt: null, source: null, models: [] };
    setConnection(entry, "not_connected", "Custom provider endpoint changed — fetch models or test connection.");
  }
  await persistProviderConfigFile(file);
  await auditLog({
    source: "admin",
    action: "ai_custom_provider_update",
    message: `Custom AI provider "${record.displayName}" updated by ${actor.name}`,
    meta: { id, providerId, fields: [...updates.map((u) => u.field), ...(input.apiKey !== undefined ? ["apiKey"] : [])] },
  });
  return viewOf(record, file);
}

export async function deleteCustomProvider(id: string, actor: ServiceActor): Promise<void> {
  const record = await getCustomProviderRecordById(id);
  if (!record) throw new Error("Custom provider not found");
  const providerId = customProviderId(record.providerKey);
  await deleteCustomProviderRecord(id);
  await removeProviderConfigEntry(providerId);
  await auditLog({
    source: "admin",
    action: "ai_custom_provider_delete",
    message: `Custom AI provider "${record.displayName}" deleted by ${actor.name}`,
    meta: { id, providerId },
  });
}

/** Entry view with the decrypted custom key only for sanitizeEntry (never persisted). */
export function customEntryWithSecret(entry: Parameters<typeof sanitizeEntry>[0], apiKey: string) {
  return sanitizeEntry({ ...entry, apiKey });
}
