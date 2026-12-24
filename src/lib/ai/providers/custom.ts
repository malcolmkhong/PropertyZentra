/**
 * [INPUT]: depends on Prisma AiCustomProvider, provider preset helpers and the provider secret box
 * [OUTPUT]: exports custom provider metadata CRUD records, preset conversion, sanitized credential-aware views and validation helpers
 * [POS]: server-only persistence layer for dynamic provider metadata; canonical credentials live in AiProviderCredential and provider-config composes it
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */
import { db } from "@/lib/core/db";
import type { Prisma } from "@prisma/client";
import {
  CUSTOM_PROVIDER_KEY_PATTERN,
  customProviderId,
  customProviderKeyFromId,
  customProviderPresetFrom,
  type AiProviderPreset,
} from "./presets";
import { decryptProviderSecret, maskProviderSecret } from "./secret-box";
import { validatePublicHttpsUrlWithDns } from "@/lib/ai/url-safety";

export type CustomProviderApiType = "openai_compatible" | "anthropic_compatible";

export type CustomProviderRecord = {
  id: string;
  providerKey: string;
  displayName: string;
  apiType: string;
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
  discoveryEndpoint: string | null;
  pricingEndpoint: string | null;
  isEnabled: boolean;
  hasApiKey: boolean;
  apiKeyMasked: string;
  syncStatus: string;
  lastSyncAt: string | null;
  lastSyncError: string | null;
};

function store(client?: Prisma.TransactionClient) {
  return (client ?? db).aiCustomProvider;
}

export function normalizeApiType(value: unknown): CustomProviderApiType {
  const raw = String(value ?? "openai_compatible").trim().toLowerCase();
  if (raw === "anthropic" || raw === "anthropic_compatible") return "anthropic_compatible";
  return "openai_compatible";
}

async function validateOptionalPathOrUrl(value: unknown, field: string, allowUrl = true): Promise<string | null> {
  if (value === undefined || value === null || String(value).trim() === "") return null;
  const text = String(value).trim();
  if (text.length > 500) throw new Error(`${field} must be at most 500 characters`);
  if (/^https?:\/\//i.test(text)) {
    if (!allowUrl) throw new Error(`${field} must be a path`);
    if (/^https:\/\//i.test(text)) return validatePublicHttpsUrlWithDns(text, field);
    throw new Error(`${field} must use a public https URL or be a path`);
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

export async function listCustomProviderRecords(client?: Prisma.TransactionClient): Promise<CustomProviderRecord[]> {
  const delegate = store(client);
  try {
    return (await delegate.findMany({ orderBy: { displayName: "asc" } })) as CustomProviderRecord[];
  } catch {
    return [];
  }
}

export async function getCustomProviderRecordByKey(providerKey: string, client?: Prisma.TransactionClient): Promise<CustomProviderRecord | null> {
  try {
    return (await store(client).findUnique({ where: { providerKey } })) as CustomProviderRecord | null;
  } catch {
    return null;
  }
}

export async function getCustomProviderRecordById(id: string, client?: Prisma.TransactionClient): Promise<CustomProviderRecord | null> {
  try {
    return (await store(client).findUnique({ where: { id } })) as CustomProviderRecord | null;
  } catch {
    return null;
  }
}

export async function getCustomProviderRecordByProviderId(providerId: string, client?: Prisma.TransactionClient): Promise<CustomProviderRecord | null> {
  const key = customProviderKeyFromId(providerId);
  return key ? getCustomProviderRecordByKey(key, client) : null;
}

export async function createCustomProviderRecord(input: CustomProviderInput, client?: Prisma.TransactionClient): Promise<CustomProviderRecord> {
  const providerKey = validateProviderKey(input.providerKey);
  const displayName = validateDisplayName(input.displayName);
  const apiType = normalizeApiType(input.apiType);
  const discoveryEndpoint = await validateOptionalPathOrUrl(input.discoveryEndpoint, "discoveryEndpoint");
  const pricingEndpoint = await validateOptionalPathOrUrl(input.pricingEndpoint, "pricingEndpoint");
  if (await getCustomProviderRecordByKey(providerKey, client)) throw new Error(`Custom provider "${providerKey}" already exists`);
  return (await store(client).create({
    data: {
      providerKey,
      displayName,
      gatewayProviderPath: "",
      apiType,
      discoveryEndpoint,
      pricingEndpoint,
      isEnabled: input.isEnabled !== false,
    },
  })) as CustomProviderRecord;
}

export async function updateCustomProviderRecord(id: string, input: CustomProviderInput, client?: Prisma.TransactionClient): Promise<CustomProviderRecord> {
  const existing = await getCustomProviderRecordById(id, client);
  if (!existing) throw new Error("Custom provider not found");
  const data: Record<string, unknown> = {};
  if (input.displayName !== undefined) data.displayName = validateDisplayName(input.displayName);
  if (input.apiType !== undefined) data.apiType = normalizeApiType(input.apiType);
  if (input.discoveryEndpoint !== undefined) data.discoveryEndpoint = await validateOptionalPathOrUrl(input.discoveryEndpoint, "discoveryEndpoint");
  if (input.pricingEndpoint !== undefined) data.pricingEndpoint = await validateOptionalPathOrUrl(input.pricingEndpoint, "pricingEndpoint");
  if (input.isEnabled !== undefined) data.isEnabled = input.isEnabled === true;
  return (await store(client).update({ where: { id }, data })) as CustomProviderRecord;
}

export async function deleteCustomProviderRecord(id: string, client?: Prisma.TransactionClient): Promise<CustomProviderRecord | null> {
  const existing = await getCustomProviderRecordById(id, client);
  if (!existing) return null;
  await store(client).delete({ where: { id } });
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
  return customProviderPresetFrom({
    providerKey: record.providerKey,
    displayName: record.displayName,
    apiType: record.apiType,
    discoveryEndpoint: record.discoveryEndpoint,
  });
}

export function sanitizeCustomProvider(record: CustomProviderRecord, encryptedKey: string | null): CustomProviderSanitized {
  const stored = encryptedKey ?? null;
  let plain = "";
  try {
    plain = decryptProviderSecret(stored);
  } catch {
    plain = "";
  }
  return {
    id: record.id,
    providerId: customProviderId(record.providerKey),
    providerKey: record.providerKey,
    displayName: record.displayName,
    apiType: normalizeApiType(record.apiType),
    discoveryEndpoint: record.discoveryEndpoint,
    pricingEndpoint: record.pricingEndpoint,
    isEnabled: record.isEnabled,
    hasApiKey: Boolean(stored),
    apiKeyMasked: maskProviderSecret(plain),
    syncStatus: record.syncStatus,
    lastSyncAt: record.lastSyncAt?.toISOString() ?? null,
    lastSyncError: record.lastSyncError,
  };
}
