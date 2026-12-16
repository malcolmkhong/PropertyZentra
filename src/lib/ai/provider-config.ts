/**
 * [INPUT]: depends on Prisma Setting rows, provider presets, custom provider records and provider secret box
 * [OUTPUT]: exports per-provider config store load/persist/patch/sanitize, runtime resolution, connection recording and entry removal
 * [POS]: server-only configuration store for static and custom providers; admin routes, AI tools, runtime and assistant model lists read and write through it
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 *
 * Server-only per-provider AI configuration store.
 *
 * Server-only per-provider AI configuration store.
 *  *
 *  * Each provider keeps its OWN api key, base URL, selected model, model cache
 *  * and connection status — switching providers never mixes credentials or model
 *  * lists between providers. Everything lives in a single Setting row
 *  * (`aiProviderConfig`) that is managed exclusively through these helpers and
 *  * the /api/admin/ai/provider-config endpoints:
 *  *
 *  * - raw API keys are NEVER returned to the client (masked previews only)
 *  * - the row is excluded from the generic settings API responses
 *  * - legacy global keys (aiApiKey/aiBaseUrl/aiModel/aiModelsCache) are migrated
 *  *   into the store once, for the provider that was configured at migration time
 */
import { db } from "@/lib/core/db";
import {
  cacheForProvider,
  customProviderKeyFromId,
  customProviderPresetFrom,
  isAiProviderId,
  isCustomProviderId,
  isTextModel,
  parseAiModelsCache,
  resolveAiBaseUrl,
  resolveAiProvider,
  type AiModelInfo,
  type AiModelsCache,
  type AiProviderPreset,
} from "@/lib/ai/providers";
import { customProviderPreset, customProviderRuntimeKey, getCustomProviderRecordByProviderId } from "@/lib/ai/providers/custom";
import { decryptProviderSecret, encryptProviderSecret, isEncryptedProviderSecret } from "@/lib/ai/providers/secret-box";

export type ProviderConnectionStatus = "not_connected" | "connected" | "invalid_key" | "error";

export type ProviderEntry = {
  apiKey: string;
  baseUrl: string;
  selectedModel: string;
  modelsCache: { syncedAt: string | null; source: "api" | "static" | null; models: AiModelInfo[] };
  connection: { status: ProviderConnectionStatus; checkedAt: string | null; message: string | null };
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

function normalizeEntry(v: unknown): ProviderEntry {
  const entry = emptyEntry();
  if (!v || typeof v !== "object") return entry;
  const raw = v as Partial<ProviderEntry>;
  if (typeof raw.apiKey === "string") {
    try {
      entry.apiKey = decryptProviderSecret(raw.apiKey);
    } catch {
      entry.apiKey = "";
    }
  }
  if (typeof raw.baseUrl === "string") entry.baseUrl = raw.baseUrl;
  if (typeof raw.selectedModel === "string") entry.selectedModel = raw.selectedModel;
  if (raw.modelsCache && Array.isArray(raw.modelsCache.models)) {
    entry.modelsCache = {
      syncedAt: typeof raw.modelsCache.syncedAt === "string" ? raw.modelsCache.syncedAt : null,
      source: raw.modelsCache.source === "api" || raw.modelsCache.source === "static" ? raw.modelsCache.source : null,
      models: raw.modelsCache.models
        .filter((m): m is AiModelInfo => !!m && typeof m.id === "string")
        .slice(0, MAX_MODELS),
    };
  }
  if (raw.connection && typeof raw.connection === "object") {
    const connection = raw.connection as Partial<ProviderEntry["connection"]>;
    const status: ProviderConnectionStatus =
      connection.status === "connected" || connection.status === "invalid_key" || connection.status === "error" ? connection.status : "not_connected";
    entry.connection = {
      status,
      checkedAt: typeof connection.checkedAt === "string" ? connection.checkedAt : null,
      message: typeof connection.message === "string" ? connection.message : null,
    };
  }
  return entry;
}

function normalizeFile(raw: string | null | undefined): ProviderConfigFile {
  if (raw) {
    try {
      const parsed = JSON.parse(raw) as { providers?: Record<string, unknown> };
      if (parsed && typeof parsed === "object" && parsed.providers && typeof parsed.providers === "object") {
        const providers: Record<string, ProviderEntry> = {};
        // Slots of providers that no longer exist in the registry are dropped
        for (const [id, v] of Object.entries(parsed.providers)) {
          if (isAiProviderId(id)) providers[id] = normalizeEntry(v);
        }
        return { version: 1, providers };
      }
    } catch {
      // fall through to a fresh file
    }
  }
  return { version: 1, providers: {} };
}

async function readLegacyRows(): Promise<Record<string, string>> {
  const rows = await db.setting.findMany({
    where: { key: { in: ["aiProvider", "aiApiKey", "aiBaseUrl", "aiModel", "aiModelsCache"] } },
    select: { key: true, value: true },
  });
  return Object.fromEntries(rows.map((r) => [r.key, r.value]));
}

async function writeRawSetting(value: string): Promise<void> {
  await db.setting.upsert({
    where: { key: PROVIDER_CONFIG_KEY },
    update: { value },
    create: { key: PROVIDER_CONFIG_KEY, value, group: "ai", label: "AI provider configuration (server-managed)" },
  });
}

/** Persisted form: provider API keys are encrypted before writing the Setting row. */
function serializeFile(file: ProviderConfigFile): ProviderConfigFile {
  const providers: Record<string, ProviderEntry> = {};
  for (const [id, entry] of Object.entries(file.providers)) {
    providers[id] = {
      ...entry,
      apiKey: entry.apiKey ? encryptProviderSecret(entry.apiKey) : "",
    };
  }
  return { version: 1, providers };
}

function rawFileHasPlaintextKeys(raw: string | null | undefined): boolean {
  if (!raw) return false;
  try {
    const parsed = JSON.parse(raw) as { providers?: Record<string, { apiKey?: unknown }> };
    return Object.values(parsed?.providers ?? {}).some((entry) => {
      const apiKey = entry?.apiKey;
      return typeof apiKey === "string" && apiKey.trim() !== "" && !isEncryptedProviderSecret(apiKey);
    });
  } catch {
    return false;
  }
}

/**
 * Load the config file, migrating legacy global AI settings into the entry of
 * the currently selected provider exactly once (only when that entry is
 * completely untouched — credentials are never copied into other providers).
 */
export async function loadProviderConfigFile(): Promise<{ file: ProviderConfigFile; migrated: boolean }> {
  const [row, legacy] = await Promise.all([
    db.setting.findUnique({ where: { key: PROVIDER_CONFIG_KEY } }),
    readLegacyRows(),
  ]);
  const file = normalizeFile(row?.value);
  if (rawFileHasPlaintextKeys(row?.value)) {
    try {
      await persistProviderConfigFile(file);
    } catch {
      // Keep legacy plaintext readable until the encryption secret is configured; the next save retries.
    }
  }
  // Only migrate legacy keys into a provider the admin actually selected —
  // never into the dropdown's placeholder preset.
  if (!isAiProviderId(legacy.aiProvider)) return { file, migrated: false };
  const selected = legacy.aiProvider;
  let migrated = false;

  if (!file.providers[selected]) {
    file.providers[selected] = emptyEntry();
    const entry = file.providers[selected];
    const legacyKey = (legacy.aiApiKey ?? "").trim();
    const legacyBase = (legacy.aiBaseUrl ?? "").trim();
    const legacyModel = (legacy.aiModel ?? "").trim();
    const legacyCache = cacheForProvider(parseAiModelsCache(legacy.aiModelsCache), selected);
    if (legacyKey || legacyBase || legacyModel || legacyCache.models.length > 0) {
      entry.apiKey = legacyKey;
      entry.baseUrl = legacyBase;
      entry.selectedModel = legacyModel;
      entry.modelsCache = { syncedAt: legacyCache.syncedAt, source: legacyCache.source, models: legacyCache.models };
      entry.connection = {
        status: "not_connected",
        checkedAt: null,
        message: "Imported from previous settings — fetch models to verify the connection.",
      };
      migrated = true;
    }
  }
  if (migrated) await persistProviderConfigFile(file);
  return { file, migrated };
}

/** Get (and lazily create) one provider's entry inside the file */
export function getEntry(file: ProviderConfigFile, providerId: string): { entry: ProviderEntry; existed: boolean } {
  const existed = Boolean(file.providers[providerId]);
  if (!existed) file.providers[providerId] = emptyEntry();
  return { entry: file.providers[providerId], existed };
}

export async function persistProviderConfigFile(file: ProviderConfigFile): Promise<void> {
  await writeRawSetting(JSON.stringify(serializeFile(file)));
}

/** Drop one provider's saved entry (used when a custom provider is deleted). */
export async function removeProviderConfigEntry(providerId: string): Promise<void> {
  const { file } = await loadProviderConfigFile();
  if (!Object.prototype.hasOwnProperty.call(file.providers, providerId)) return;
  delete file.providers[providerId];
  await persistProviderConfigFile(file);
}

export function setConnection(entry: ProviderEntry, status: ProviderConnectionStatus, message: string | null): void {
  entry.connection = { status, checkedAt: new Date().toISOString(), message: message ? message.slice(0, 400) : null };
}

export type ProviderPatch = { baseUrl?: unknown; apiKey?: unknown; selectedModel?: unknown };
export type ProviderPatchUpdate = { field: "baseUrl" | "apiKey" | "selectedModel"; masked?: string };

/**
 * Validate and apply a patch to one provider entry — shared by
 * PUT /api/admin/ai/provider-config and the AI ai_provider_update tool.
 * Throws before mutating anything when the input is invalid.
 */
export function applyProviderPatch(entry: ProviderEntry, patch: ProviderPatch): ProviderPatchUpdate[] {
  const baseUrl = patch.baseUrl !== undefined ? String(patch.baseUrl).trim() : undefined;
  const apiKey = patch.apiKey !== undefined ? String(patch.apiKey).trim() : undefined;
  const model = patch.selectedModel !== undefined ? String(patch.selectedModel).trim() : undefined;
  if (baseUrl !== undefined && baseUrl !== "" && (!/^https:\/\/\S+$/i.test(baseUrl) || baseUrl.length > 500)) {
    throw new Error("Base URL must be empty or a https URL (max 500 characters)");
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
    // A new key is unverified until the next fetch/test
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

/**
 * Resolve the effective runtime credentials for one provider — entry values
 * only. Legacy global keys are NOT consulted here (they were migrated into the
 * selected provider's entry on first load); this guarantees one provider's
 * credentials never leak into another provider's requests.
 */
export async function resolveProviderRuntime(providerId?: string): Promise<{
  preset: AiProviderPreset;
  /** false when no supported provider is saved in the `aiProvider` setting */
  providerSelected: boolean;
  entry: ProviderEntry;
  file: ProviderConfigFile;
  apiKey: string;
  baseUrl: string | null;
  selectedModel: string;
  modelsCache: AiModelsCache;
}> {
  const { file } = await loadProviderConfigFile();
  const selectedRow = await db.setting.findUnique({ where: { key: "aiProvider" }, select: { value: true } });
  const requested = providerId ?? selectedRow?.value;
  if (isCustomProviderId(requested)) {
    const record = await getCustomProviderRecordByProviderId(requested);
    const fallbackKey = customProviderKeyFromId(requested) ?? "unknown";
    const preset = record
      ? customProviderPreset(record)
      : customProviderPresetFrom({ providerKey: fallbackKey, displayName: "Custom provider", apiType: "openai_compatible" });
    const { entry } = getEntry(file, preset.id);
    const apiKey = record ? customProviderRuntimeKey(record) : "";
    return {
      preset,
      providerSelected: Boolean(record?.isEnabled),
      entry,
      file,
      apiKey,
      baseUrl: resolveAiBaseUrl(preset, entry.baseUrl),
      selectedModel: entry.selectedModel.trim(),
      modelsCache: { ...entry.modelsCache, providerId: preset.id },
    };
  }
  const preset = resolveAiProvider(requested);
  const { entry } = getEntry(file, preset.id);
  return {
    preset,
    providerSelected: isAiProviderId(requested),
    entry,
    file,
    apiKey: entry.apiKey.trim(),
    baseUrl: resolveAiBaseUrl(preset, entry.baseUrl),
    selectedModel: entry.selectedModel.trim(),
    modelsCache: { ...entry.modelsCache, providerId: preset.id },
  };
}

/** Text-capable models of the selected provider — for copilot configure dialogs */
export async function getPlatformModelSummary(): Promise<{ options: AiModelInfo[]; platformModel: string; providerLabel: string }> {
  const { preset, entry, selectedModel } = await resolveProviderRuntime();
  const textModels = entry.modelsCache.models.filter(isTextModel);
  const options = textModels.length > 0 ? textModels : preset.knownModels.filter((m) => isTextModel(m));
  return { options, platformModel: selectedModel, providerLabel: preset.vendor };
}

/** Record the outcome of a verification event (fetch models / test / remove key) */
export async function recordProviderConnection(
  providerId: string,
  status: ProviderConnectionStatus,
  message: string | null,
): Promise<void> {
  const { file } = await loadProviderConfigFile();
  const { entry } = getEntry(file, providerId);
  setConnection(entry, status, message);
  await persistProviderConfigFile(file);
}
