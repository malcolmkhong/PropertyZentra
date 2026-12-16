/**
 * [INPUT]: depends on Prisma AiCustomProvider, provider preset helpers and the provider secret box
 * [OUTPUT]: exports custom provider CRUD records, preset conversion, key encryption/masking and sanitized views
 * [POS]: server-only persistence layer for dynamic custom providers; provider-config and services compose it
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */
import { db } from "@/lib/core/db";
import {
  CUSTOM_PROVIDER_KEY_PATTERN,
  customProviderId,
  customProviderKeyFromId,
  customProviderPresetFrom,
  isCustomProviderId,
  type AiProviderPreset,
} from "./presets";
import { decryptProviderSecret, encryptProviderSecret, maskProviderSecret } from "./secret-box";

export type CustomProviderApiType = "openai_compatible" | "anthropic_compatible";

export type CustomProviderRecord = {
  id: string;
  providerKey: string;
  displayName: string;
  gatewayProviderPath: string;
  apiType: string;
  encryptedApiKey: string | null;
  discoveryEndpoint: string | null;
  pricingEndpoint: string | null;
  isEnabled: boolean;
  syncStatus: string;
  lastSyncAt: Date | null;
  lastSyncError: string | null;
  createdAt: Date;
  updatedAt: Date;
};

export type CustomProviderInput = {
  providerKey?: unknown;
  displayName?: unknown;
  apiType?: unknown;
  gatewayProviderPath?: unknown;
  discoveryEndpoint?: unknown;
  pricingEndpoint?: unknown;
  isEnabled?: unknown;
  apiKey?: unknown;
  removeApiKey?: unknown;
};

export type CustomProviderSanitized = {
  id: string;
  providerId: string;
  providerKey: string;
  displayName: string;
  apiType: CustomProviderApiType;
  gatewayProviderPath: string;
  discoveryEndpoint: string | null;
  pricingEndpoint: string | null;
  isEnabled: boolean;
  hasApiKey: boolean;
  apiKeyMasked: string;
  syncStatus: string;
  lastSyncAt: string | null;
  lastSyncError: string | null;
};

function store() {
  return db.aiCustomProvider;
}

export function normalizeApiType(value: unknown): CustomProviderApiType {
  const raw = String(value ?? "openai_compatible").trim().toLowerCase();
  if (raw === "anthropic" || raw === "anthropic_compatible") return "anthropic_compatible";
  return "openai_compatible";
}

function validateHttps(value: unknown, field: string, optional = false): string | null {
  if (value === undefined || value === null || String(value).trim() === "") {
    if (optional) return null;
    throw new Error(`${field} is required`);
  }
  const text = String(value).trim();
  if (!/^https:\/\/\S+$/i.test(text) || text.length > 500) throw new Error(`${field} must be a https URL (max 500 characters)`);
  return text.replace(/\/+$/, "");
}

function validateOptionalPathOrUrl(value: unknown, field: string, allowUrl = true): string | null {
  if (value === undefined || value === null || String(value).trim() === "") return null;
  const text = String(value).trim();
  if (text.length > 500) throw new Error(`${field} must be at most 500 characters`);
  if (/^https?:\/\//i.test(text)) {
    if (!allowUrl) throw new Error(`${field} must be a path`);
    if (/^https:\/\//i.test(text)) return text;
    throw new Error(`${field} must use https or be a path`);
  }
  const path = text.replace(/^\/+/, "");
  const safe = path.length > 0 && path.split("/").every((segment) => /^[A-Za-z0-9._~-]+$/.test(segment) && segment !== "." && segment !== "..");
  if (safe) return text;
  throw new Error(`${field} must be a https URL or a path`);
}

export function validateProviderKey(value: unknown): string {
  const key = String(value ?? "").trim().toLowerCase();
  if (!CUSTOM_PROVIDER_KEY_PATTERN.test(key)) throw new Error("providerKey must start with a letter and use 2-40 lowercase letters, numbers, _ or -");
  return key;
}

export function validateDisplayName(value: unknown): string {
  const name = String(value ?? "").trim();
  if (name.length < 2 || name.length > 80) throw new Error("displayName must be 2-80 characters");
  return name;
}

export async function listCustomProviderRecords(): Promise<CustomProviderRecord[]> {
  const delegate = (db as unknown as { aiCustomProvider?: typeof db.aiCustomProvider }).aiCustomProvider;
  if (!delegate) return [];
  try {
    return (await delegate.findMany({ orderBy: { displayName: "asc" } })) as CustomProviderRecord[];
  } catch {
    return [];
  }
}

export async function getCustomProviderRecordByKey(providerKey: string): Promise<CustomProviderRecord | null> {
  const delegate = (db as unknown as { aiCustomProvider?: typeof db.aiCustomProvider }).aiCustomProvider;
  if (!delegate) return null;
  try {
    return (await delegate.findUnique({ where: { providerKey } })) as CustomProviderRecord | null;
  } catch {
    return null;
  }
}

export async function getCustomProviderRecordById(id: string): Promise<CustomProviderRecord | null> {
  const delegate = (db as unknown as { aiCustomProvider?: typeof db.aiCustomProvider }).aiCustomProvider;
  if (!delegate) return null;
  try {
    return (await delegate.findUnique({ where: { id } })) as CustomProviderRecord | null;
  } catch {
    return null;
  }
}

export async function getCustomProviderRecordByProviderId(providerId: string): Promise<CustomProviderRecord | null> {
  const key = customProviderKeyFromId(providerId);
  return key ? getCustomProviderRecordByKey(key) : null;
}

export async function createCustomProviderRecord(input: CustomProviderInput): Promise<CustomProviderRecord> {
  const providerKey = validateProviderKey(input.providerKey);
  const displayName = validateDisplayName(input.displayName);
  const apiType = normalizeApiType(input.apiType);
  const gatewayProviderPath = validateOptionalPathOrUrl(input.gatewayProviderPath, "gatewayProviderPath", false) ?? "";
  const discoveryEndpoint = validateOptionalPathOrUrl(input.discoveryEndpoint, "discoveryEndpoint");
  const pricingEndpoint = validateOptionalPathOrUrl(input.pricingEndpoint, "pricingEndpoint");
  const apiKey = typeof input.apiKey === "string" ? input.apiKey.trim() : "";
  if (apiKey.length > 500) throw new Error("apiKey must be at most 500 characters");
  if (await getCustomProviderRecordByKey(providerKey)) throw new Error(`Custom provider "${providerKey}" already exists`);
  return (await store().create({
    data: {
      providerKey,
      displayName,
      apiType,
      gatewayProviderPath,
      discoveryEndpoint,
      pricingEndpoint,
      encryptedApiKey: apiKey ? encryptProviderSecret(apiKey) : null,
      isEnabled: input.isEnabled !== false,
    },
  })) as CustomProviderRecord;
}

export async function updateCustomProviderRecord(id: string, input: CustomProviderInput): Promise<CustomProviderRecord> {
  const existing = await getCustomProviderRecordById(id);
  if (!existing) throw new Error("Custom provider not found");
  const data: Record<string, unknown> = {};
  if (input.displayName !== undefined) data.displayName = validateDisplayName(input.displayName);
  if (input.apiType !== undefined) data.apiType = normalizeApiType(input.apiType);
  if (input.gatewayProviderPath !== undefined) data.gatewayProviderPath = validateOptionalPathOrUrl(input.gatewayProviderPath, "gatewayProviderPath", false) ?? "";
  if (input.discoveryEndpoint !== undefined) data.discoveryEndpoint = validateOptionalPathOrUrl(input.discoveryEndpoint, "discoveryEndpoint");
  if (input.pricingEndpoint !== undefined) data.pricingEndpoint = validateOptionalPathOrUrl(input.pricingEndpoint, "pricingEndpoint");
  if (input.isEnabled !== undefined) data.isEnabled = input.isEnabled === true;
  if (input.removeApiKey === true) data.encryptedApiKey = null;
  if (typeof input.apiKey === "string") {
    const apiKey = input.apiKey.trim();
    if (apiKey.length > 500) throw new Error("apiKey must be at most 500 characters");
    data.encryptedApiKey = apiKey ? encryptProviderSecret(apiKey) : null;
  }
  return (await store().update({ where: { id }, data })) as CustomProviderRecord;
}

export async function deleteCustomProviderRecord(id: string): Promise<CustomProviderRecord | null> {
  const existing = await getCustomProviderRecordById(id);
  if (!existing) return null;
  await store().delete({ where: { id } });
  return existing;
}

export async function setCustomProviderSyncResult(
  providerId: string,
  result: { ok: boolean; message?: string | null },
): Promise<void> {
  const record = await getCustomProviderRecordByProviderId(providerId);
  if (!record) return;
  const delegate = (db as unknown as { aiCustomProvider?: typeof db.aiCustomProvider }).aiCustomProvider;
  if (!delegate) return;
  await delegate.update({
    where: { id: record.id },
    data: {
      syncStatus: result.ok ? "synced" : "error",
      lastSyncAt: new Date(),
      lastSyncError: result.ok ? null : (result.message ?? "Sync failed").slice(0, 400),
    },
  }).catch(() => undefined);
}

export function customProviderPreset(record: CustomProviderRecord): AiProviderPreset {
  const preset = customProviderPresetFrom({
    providerKey: record.providerKey,
    displayName: record.displayName,
    apiType: record.apiType,
    gatewayProviderPath: record.gatewayProviderPath,
    discoveryEndpoint: record.discoveryEndpoint,
  });
  return { ...preset, requiresApiKey: false };
}

export function customProviderRuntimeKey(record: CustomProviderRecord): string {
  try {
    return decryptProviderSecret(record.encryptedApiKey);
  } catch {
    throw new Error("Stored custom provider API key could not be decrypted; replace the key in Admin → AI providers");
  }
}

export function sanitizeCustomProvider(record: CustomProviderRecord): CustomProviderSanitized {
  let plain = "";
  try {
    plain = decryptProviderSecret(record.encryptedApiKey);
  } catch {
    plain = "";
  }
  return {
    id: record.id,
    providerId: customProviderId(record.providerKey),
    providerKey: record.providerKey,
    displayName: record.displayName,
    apiType: normalizeApiType(record.apiType),
    gatewayProviderPath: record.gatewayProviderPath,
    discoveryEndpoint: record.discoveryEndpoint,
    pricingEndpoint: record.pricingEndpoint,
    isEnabled: record.isEnabled,
    hasApiKey: Boolean(record.encryptedApiKey),
    apiKeyMasked: maskProviderSecret(plain),
    syncStatus: record.syncStatus,
    lastSyncAt: record.lastSyncAt?.toISOString() ?? null,
    lastSyncError: record.lastSyncError,
  };
}

export function isCustomProviderProviderId(id: string): boolean {
  return isCustomProviderId(id);
}
