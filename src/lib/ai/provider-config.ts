/**
 * Server-only per-provider AI configuration store.
 *
 * Each provider keeps its OWN api key, base URL, selected model, model cache
 * and connection status — switching providers never mixes credentials or model
 * lists between providers. Everything lives in a single Setting row
 * (`aiProviderConfig`) that is managed exclusively through these helpers and
 * the /api/admin/ai/provider-config endpoints:
 *
 * - raw API keys are NEVER returned to the client (masked previews only)
 * - the row is excluded from the generic settings API responses
 * - legacy global keys (aiApiKey/aiBaseUrl/aiModel/aiModelsCache) are migrated
 *   into the store once, for the provider that was configured at migration time
 */
import { db } from "@/lib/db";
import {
  BUILTIN_DEFAULT_MODEL,
  cacheForProvider,
  isTextModel,
  parseAiModelsCache,
  resolveAiBaseUrl,
  resolveAiProvider,
  type AiModelInfo,
  type AiModelsCache,
  type AiProviderPreset,
} from "@/lib/ai-providers";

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
  const e = emptyEntry();
  if (!v || typeof v !== "object") return e;
  const raw = v as Partial<ProviderEntry>;
  if (typeof raw.apiKey === "string") e.apiKey = raw.apiKey;
  if (typeof raw.baseUrl === "string") e.baseUrl = raw.baseUrl;
  if (typeof raw.selectedModel === "string") e.selectedModel = raw.selectedModel;
  if (raw.modelsCache && Array.isArray(raw.modelsCache.models)) {
    e.modelsCache = {
      syncedAt: typeof raw.modelsCache.syncedAt === "string" ? raw.modelsCache.syncedAt : null,
      source: raw.modelsCache.source === "api" || raw.modelsCache.source === "static" ? raw.modelsCache.source : null,
      models: raw.modelsCache.models
        .filter((m): m is AiModelInfo => !!m && typeof m.id === "string")
        .slice(0, MAX_MODELS),
    };
  }
  if (raw.connection && typeof raw.connection === "object") {
    const c = raw.connection as Partial<ProviderEntry["connection"]>;
    const status: ProviderConnectionStatus =
      c.status === "connected" || c.status === "invalid_key" || c.status === "error" ? c.status : "not_connected";
    e.connection = {
      status,
      checkedAt: typeof c.checkedAt === "string" ? c.checkedAt : null,
      message: typeof c.message === "string" ? c.message : null,
    };
  }
  return e;
}

function normalizeFile(raw: string | null | undefined): ProviderConfigFile {
  if (raw) {
    try {
      const parsed = JSON.parse(raw) as { providers?: Record<string, unknown> };
      if (parsed && typeof parsed === "object" && parsed.providers && typeof parsed.providers === "object") {
        const providers: Record<string, ProviderEntry> = {};
        for (const [id, v] of Object.entries(parsed.providers)) providers[id] = normalizeEntry(v);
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
  const selected = resolveAiProvider(legacy.aiProvider).id;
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
  if (migrated) await writeRawSetting(JSON.stringify(file));
  return { file, migrated };
}

/** Get (and lazily create) one provider's entry inside the file */
export function getEntry(file: ProviderConfigFile, providerId: string): { entry: ProviderEntry; existed: boolean } {
  const existed = Boolean(file.providers[providerId]);
  if (!existed) file.providers[providerId] = emptyEntry();
  return { entry: file.providers[providerId], existed };
}

export async function persistProviderConfigFile(file: ProviderConfigFile): Promise<void> {
  await writeRawSetting(JSON.stringify(file));
}

export function setConnection(entry: ProviderEntry, status: ProviderConnectionStatus, message: string | null): void {
  entry.connection = { status, checkedAt: new Date().toISOString(), message: message ? message.slice(0, 400) : null };
}

/** Masked preview — never the raw key */
export function maskApiKey(key: string): string {
  const k = key.trim();
  if (!k) return "";
  if (k.length <= 8) return "••••";
  return `${k.slice(0, 4)}…${k.slice(-4)}`;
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
  entry: ProviderEntry;
  file: ProviderConfigFile;
  apiKey: string;
  baseUrl: string | null;
  selectedModel: string;
  modelsCache: AiModelsCache;
}> {
  const { file } = await loadProviderConfigFile();
  const selectedRow = await db.setting.findUnique({ where: { key: "aiProvider" }, select: { value: true } });
  const preset = resolveAiProvider(providerId ?? selectedRow?.value);
  const { entry } = getEntry(file, preset.id);
  return {
    preset,
    entry,
    file,
    apiKey: entry.apiKey.trim(),
    baseUrl: resolveAiBaseUrl(preset, entry.baseUrl),
    selectedModel: entry.selectedModel.trim() || (preset.isBuiltin ? BUILTIN_DEFAULT_MODEL : ""),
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
