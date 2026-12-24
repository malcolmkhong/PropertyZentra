/**
 * [INPUT]: depends on Prisma AiProviderConfig/AiProviderCredential rows, provider selection store, provider presets, custom provider records, provider credential store and config lock
 * [OUTPUT]: exports per-provider config store load/persist/patch/sanitize, runtime resolution, connection recording and entry removal
 * [POS]: server-only configuration store for static and custom providers; admin routes, AI tools, runtime and assistant model lists read and write through it
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 *
 * Each provider keeps its own base URL, selected model, model cache, connection
 * status and encrypted credential. The normalized tables are canonical; the
 * old Setting JSON blob is read only as a pre-migration fallback.
 */
import { db } from "@/lib/core/db";
import type { Prisma } from "@prisma/client";
import { isPublicHttpsUrl } from "@/lib/ai/url-safety";
import { getSelectedProviderId } from "@/lib/ai/platform-selection";
import { ensureSelectedCatalogModel, getProviderCatalogState } from "@/lib/ai/model-catalog";
import { withProviderConfigLock } from "@/lib/ai/provider-config-lock";
import {
  customProviderKeyFromId,
  customProviderPresetFrom,
  isAiProviderId,
  isCustomProviderId,
  isTextModel,
  resolveAiBaseUrl,
  resolveAiProvider,
  type AiModelInfo,
  type AiModelsCache,
  type AiProviderPreset,
} from "@/lib/ai/providers";
import { customProviderPreset, getCustomProviderRecordByProviderId } from "@/lib/ai/providers/custom";
import {
  decryptProviderCredential,
  getProviderCredentialsMap,
  setProviderCredential,
  type ProviderCredential,
} from "@/lib/ai/provider-credentials";
import { decryptProviderSecret } from "@/lib/ai/providers/secret-box";

export type ProviderConnectionStatus = "not_connected" | "connected" | "invalid_key" | "error";

export type ProviderEntry = {
  apiKey: string;
  baseUrl: string;
  selectedModel: string;
  modelsCache: { syncedAt: string | null; source: "api" | "static" | null; models: AiModelInfo[] };
  connection: { status: ProviderConnectionStatus; checkedAt: string | null; message: string | null };
  /** Derived at load time; never persisted. Set when stored ciphertext cannot be read. */
  credentialError?: string | null;
};

export type ProviderConfigFile = { version: 1; providers: Record<string, ProviderEntry> };

export const PROVIDER_CONFIG_KEY = "aiProviderConfig";
const MAX_MODELS = 500;

function emptyEntry(): ProviderEntry {
  return {
    apiKey: "",
    baseUrl: "",
    selectedModel: "",
    modelsCache: { syncedAt: null, source: null, models: [] },
    connection: { status: "not_connected", checkedAt: null, message: null },
  };
}

function normalizeModelsCache(value: unknown): ProviderEntry["modelsCache"] {
  if (!value || typeof value !== "object") return { syncedAt: null, source: null, models: [] };
  const raw = value as { syncedAt?: unknown; source?: unknown; models?: unknown };
  return {
    syncedAt: typeof raw.syncedAt === "string" ? raw.syncedAt : null,
    source: raw.source === "api" || raw.source === "static" ? raw.source : null,
    models: Array.isArray(raw.models)
      ? raw.models
          .filter((m): m is AiModelInfo => !!m && typeof (m as AiModelInfo).id === "string")
          .slice(0, MAX_MODELS)
      : [],
  };
}

function parseModelsCacheJson(raw: string | null | undefined): ProviderEntry["modelsCache"] {
  if (!raw) return normalizeModelsCache(null);
  try {
    return normalizeModelsCache(JSON.parse(raw));
  } catch {
    return normalizeModelsCache(null);
  }
}

function normalizeConnectionStatus(value: unknown): ProviderConnectionStatus {
  return value === "connected" || value === "invalid_key" || value === "error" ? value : "not_connected";
}

const CREDENTIAL_UNREADABLE =
  "Stored credential cannot be decrypted — replace the API key in Settings → AI provider.";

function entryFromRow(row: {
  providerId: string;
  baseUrl: string;
  selectedModel: string;
  modelsCacheJson: string;
  connectionStatus: string;
  connectionCheckedAt: Date | null;
  connectionMessage: string | null;
}, credential: ProviderCredential | undefined): ProviderEntry {
  let apiKey = "";
  let credentialProblem: string | null = null;
  try {
    if (credential && credential.keyVersion !== 1) throw new Error("Unsupported credential key version");
    apiKey = decryptProviderCredential(credential);
  } catch {
    apiKey = "";
    credentialProblem = CREDENTIAL_UNREADABLE;
  }
  const storedStatus = normalizeConnectionStatus(row.connectionStatus);
  return {
    apiKey,
    baseUrl: row.baseUrl,
    selectedModel: row.selectedModel,
    modelsCache: parseModelsCacheJson(row.modelsCacheJson),
    connection: {
      status: credentialProblem ? "error" : storedStatus,
      checkedAt: row.connectionCheckedAt?.toISOString() ?? null,
      message: credentialProblem ?? row.connectionMessage,
    },
    credentialError: credentialProblem,
  };
}

function normalizeEntry(v: unknown): ProviderEntry {
  const entry = emptyEntry();
  if (!v || typeof v !== "object") return entry;
  const raw = v as Partial<ProviderEntry>;
  if (typeof raw.apiKey === "string") {
    try {
      entry.apiKey = decryptProviderSecret(raw.apiKey);
    } catch {
      entry.apiKey = "";
      entry.connection = { status: "error", checkedAt: null, message: CREDENTIAL_UNREADABLE };
      entry.credentialError = CREDENTIAL_UNREADABLE;
    }
  }
  if (typeof raw.baseUrl === "string") entry.baseUrl = raw.baseUrl;
  if (typeof raw.selectedModel === "string") entry.selectedModel = raw.selectedModel;
  if (raw.modelsCache) entry.modelsCache = normalizeModelsCache(raw.modelsCache);
  if (raw.connection && typeof raw.connection === "object") {
    const connection = raw.connection as Partial<ProviderEntry["connection"]>;
    const fallback = entry.connection;
    entry.connection = {
      status: fallback.status === "error" ? "error" : normalizeConnectionStatus(connection.status),
      checkedAt: typeof connection.checkedAt === "string" ? connection.checkedAt : null,
      message: fallback.message ?? (typeof connection.message === "string" ? connection.message : null),
    };
  }
  return entry;
}

function normalizeLegacyFile(raw: string | null | undefined): ProviderConfigFile {
  if (raw) {
    try {
      const parsed = JSON.parse(raw) as { providers?: Record<string, unknown> };
      if (parsed && typeof parsed === "object" && parsed.providers && typeof parsed.providers === "object") {
        const providers: Record<string, ProviderEntry> = {};
        for (const [id, v] of Object.entries(parsed.providers)) {
          if (isAiProviderId(id)) providers[id] = normalizeEntry(v);
        }
        return { version: 1, providers };
      }
    } catch {
      // fall through to an empty store
    }
  }
  return { version: 1, providers: {} };
}

function clientOf(client?: Prisma.TransactionClient) {
  return client ?? db;
}

/** Load all provider entries from normalized tables; legacy Setting JSON is read-only fallback before migration. */
export async function loadProviderConfigFile(
  client?: Prisma.TransactionClient,
): Promise<{ file: ProviderConfigFile; migrated: boolean }> {
  const c = clientOf(client);
  const [rows, credentials] = await Promise.all([
    c.aiProviderConfig.findMany(),
    getProviderCredentialsMap(client),
  ]);
  if (rows.length > 0) {
    const providers: Record<string, ProviderEntry> = {};
    for (const row of rows) {
      if (!isAiProviderId(row.providerId)) continue;
      providers[row.providerId] = entryFromRow(row, credentials.get(row.providerId));
    }
    return { file: { version: 1, providers }, migrated: false };
  }
  const legacy = await c.setting.findUnique({ where: { key: PROVIDER_CONFIG_KEY } });
  return { file: normalizeLegacyFile(legacy?.value), migrated: false };
}

/** Get (and lazily create) one provider's entry inside the in-memory file. */
export function getEntry(file: ProviderConfigFile, providerId: string): { entry: ProviderEntry; existed: boolean } {
  const existed = Boolean(file.providers[providerId]);
  if (!existed) file.providers[providerId] = emptyEntry();
  return { entry: file.providers[providerId], existed };
}

/** Persist the full in-memory file to normalized provider config and credential tables. Call under provider-config lock. */
export async function persistProviderConfigFile(
  file: ProviderConfigFile,
  client?: Prisma.TransactionClient,
): Promise<void> {
  const c = clientOf(client);
  const ids = Object.keys(file.providers).filter(isAiProviderId);
  for (const providerId of ids) {
    const entry = file.providers[providerId];
    const modelsCacheJson = JSON.stringify(entry.modelsCache);
    const checkedAt = entry.connection.checkedAt ? new Date(entry.connection.checkedAt) : null;
    const checkedAtValue = Number.isNaN(checkedAt?.getTime() ?? 0) ? null : checkedAt;
    await c.aiProviderConfig.upsert({
      where: { providerId },
      update: {
        baseUrl: entry.baseUrl,
        selectedModel: entry.selectedModel,
        modelsCacheJson,
        connectionStatus: entry.connection.status,
        connectionCheckedAt: checkedAtValue,
        connectionMessage: entry.connection.message,
        version: { increment: 1 },
      },
      create: {
        providerId,
        baseUrl: entry.baseUrl,
        selectedModel: entry.selectedModel,
        modelsCacheJson,
        connectionStatus: entry.connection.status,
        connectionCheckedAt: checkedAtValue,
        connectionMessage: entry.connection.message,
      },
    });
    await setProviderCredential(providerId, entry.apiKey, client);
    if (entry.selectedModel.trim()) await ensureSelectedCatalogModel(providerId, entry.selectedModel, client);
  }
  await c.aiProviderConfig.deleteMany({ where: { providerId: { notIn: ids } } });
  await c.aiProviderCredential.deleteMany({ where: { providerId: { notIn: ids } } });
}

/** Drop one provider's saved entry and credential (used when a custom provider is deleted). */
export async function removeProviderConfigEntry(
  providerId: string,
  client?: Prisma.TransactionClient,
): Promise<void> {
  const c = clientOf(client);
  await c.aiProviderConfig.deleteMany({ where: { providerId } });
  await c.aiProviderCredential.deleteMany({ where: { providerId } });
}

export function setConnection(entry: ProviderEntry, status: ProviderConnectionStatus, message: string | null): void {
  entry.connection = { status, checkedAt: new Date().toISOString(), message: message ? message.slice(0, 400) : null };
}

export type ProviderPatch = { baseUrl?: unknown; apiKey?: unknown; selectedModel?: unknown };
export type ProviderPatchUpdate = { field: "baseUrl" | "apiKey" | "selectedModel"; masked?: string };

/**
 * Validate and apply a patch to one provider entry — shared by admin routes and AI tools.
 * Throws before mutating anything when the input is invalid.
 */
export function applyProviderPatch(entry: ProviderEntry, patch: ProviderPatch): ProviderPatchUpdate[] {
  const baseUrl = patch.baseUrl !== undefined ? String(patch.baseUrl).trim() : undefined;
  const apiKey = patch.apiKey !== undefined ? String(patch.apiKey).trim() : undefined;
  const model = patch.selectedModel !== undefined ? String(patch.selectedModel).trim() : undefined;
  if (baseUrl !== undefined && baseUrl !== "" && (baseUrl.length > 500 || !isPublicHttpsUrl(baseUrl))) {
    throw new Error("Base URL must be empty or a public https URL (max 500 characters)");
  }
  if (apiKey !== undefined && apiKey.length > 500) throw new Error("API key must be at most 500 characters");
  if (model !== undefined && model.length > 200) throw new Error("Model id must be at most 200 characters");

  const updates: ProviderPatchUpdate[] = [];
  if (baseUrl !== undefined && entry.baseUrl !== baseUrl) {
    entry.baseUrl = baseUrl;
    updates.push({ field: "baseUrl" });
  }
  if (apiKey !== undefined && entry.apiKey !== apiKey) {
    entry.apiKey = apiKey;
    updates.push({ field: "apiKey", masked: apiKey ? `${apiKey.slice(0, 4)}…${apiKey.slice(-4)}` : "(removed)" });
    setConnection(entry, "not_connected", apiKey ? "API key updated — fetch models to verify." : "API key removed.");
  }
  if (model !== undefined && entry.selectedModel !== model) {
    entry.selectedModel = model;
    updates.push({ field: "selectedModel" });
  }
  return updates;
}

/** Masked preview — never the raw key */
export function maskApiKey(key: string): string {
  const trimmedKey = key.trim();
  if (!trimmedKey) return "";
  if (trimmedKey.length <= 8) return "••••";
  return `${trimmedKey.slice(0, 4)}…${trimmedKey.slice(-4)}`;
}

/** Client-safe projection of one provider entry (no raw key material) */
export function sanitizeEntry(entry: ProviderEntry) {
  return {
    hasApiKey: entry.apiKey.trim() !== "",
    apiKeyMasked: maskApiKey(entry.apiKey),
    baseUrl: entry.baseUrl,
    selectedModel: entry.selectedModel,
    modelsCache: entry.modelsCache,
    connection: entry.connection,
  };
}

async function runtimeCacheFor(
  preset: AiProviderPreset,
  entry: ProviderEntry,
): Promise<{ modelsCache: AiModelsCache; selectedModelAvailable: boolean }> {
  const catalog = await getProviderCatalogState(preset.id, preset);
  if (!catalog.hasRows) {
    return {
      modelsCache: { ...entry.modelsCache, providerId: preset.id },
      selectedModelAvailable: true,
    };
  }
  return {
    modelsCache: {
      syncedAt: catalog.syncedAt,
      source: catalog.source,
      providerId: preset.id,
      models: catalog.models,
    },
    selectedModelAvailable: !catalog.blockedModelIds.includes(entry.selectedModel.trim()),
  };
}

/** Resolve the effective runtime credentials for one provider. */
export async function resolveProviderRuntime(providerId?: string): Promise<{
  preset: AiProviderPreset;
  providerSelected: boolean;
  entry: ProviderEntry;
  file: ProviderConfigFile;
  apiKey: string;
  baseUrl: string | null;
  selectedModel: string;
  selectedModelAvailable: boolean;
  modelsCache: AiModelsCache;
}> {
  const { file } = await loadProviderConfigFile();
  const requested = providerId ?? (await getSelectedProviderId());
  if (isCustomProviderId(requested)) {
    const record = await getCustomProviderRecordByProviderId(requested);
    const fallbackKey = customProviderKeyFromId(requested) ?? "unknown";
    const preset = record
      ? customProviderPreset(record)
      : customProviderPresetFrom({ providerKey: fallbackKey, displayName: "Custom provider", apiType: "openai_compatible" });
    const { entry } = getEntry(file, preset.id);
    const runtimeCache = await runtimeCacheFor(preset, entry);
    return {
      preset,
      providerSelected: Boolean(record?.isEnabled),
      entry,
      file,
      apiKey: entry.apiKey.trim(),
      baseUrl: resolveAiBaseUrl(preset, entry.baseUrl),
      selectedModel: entry.selectedModel.trim(),
      selectedModelAvailable: runtimeCache.selectedModelAvailable,
      modelsCache: runtimeCache.modelsCache,
    };
  }
  const preset = resolveAiProvider(requested);
  const { entry } = getEntry(file, preset.id);
  const runtimeCache = await runtimeCacheFor(preset, entry);
  return {
    preset,
    providerSelected: isAiProviderId(requested),
    entry,
    file,
    apiKey: entry.apiKey.trim(),
    baseUrl: resolveAiBaseUrl(preset, entry.baseUrl),
    selectedModel: entry.selectedModel.trim(),
    selectedModelAvailable: runtimeCache.selectedModelAvailable,
    modelsCache: runtimeCache.modelsCache,
  };
}

/** Text-capable models of the selected provider — for copilot configure dialogs */
export async function getPlatformModelSummary(): Promise<{ options: AiModelInfo[]; platformModel: string; providerLabel: string }> {
  const { preset, selectedModel, modelsCache } = await resolveProviderRuntime();
  const textModels = modelsCache.models.filter(isTextModel);
  const options = textModels.length > 0 ? textModels : preset.knownModels.filter((m) => isTextModel(m));
  return { options, platformModel: selectedModel, providerLabel: preset.vendor };
}

/** Record the outcome of a verification event (fetch models / test / remove key) */
export async function recordProviderConnection(
  providerId: string,
  status: ProviderConnectionStatus,
  message: string | null,
): Promise<void> {
  await withProviderConfigLock(async (tx) => {
    const { file } = await loadProviderConfigFile(tx);
    const { entry } = getEntry(file, providerId);
    setConnection(entry, status, message);
    await persistProviderConfigFile(file, tx);
  });
}
