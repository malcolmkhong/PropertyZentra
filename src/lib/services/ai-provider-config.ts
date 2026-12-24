/**
 * [INPUT]: depends on provider-config store, custom-provider service, provider registry and audit log
 * [OUTPUT]: exports previewProviderConfiguration, updateProviderConfiguration, removeProviderKey and provider mutation types
 * [POS]: single server-side write service for static and dynamic AI provider configuration; admin routes and AI tools call this boundary
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */
import { auditLog } from "@/lib/core/audit";
import {
  applyProviderPatch,
  getEntry,
  loadProviderConfigFile,
  persistProviderConfigFile,
  sanitizeEntry,
  setConnection,
  type ProviderPatchUpdate,
} from "@/lib/ai/provider-config";
import { getCustomProviderRecordByProviderId } from "@/lib/ai/providers/custom";
import { AI_PROVIDER_IDS, getAiProvider, isAiProviderId, isCustomProviderId } from "@/lib/ai/providers";
import { isPublicHttpsUrl, validatePublicHttpsUrlWithDns } from "@/lib/ai/url-safety";
import { withProviderConfigLock } from "@/lib/ai/provider-config-lock";
import { getCustomProviderView, updateCustomProvider, type CustomProviderView } from "./custom-providers";
import { ServiceError, actorMeta, type ServiceActor } from "./service-utils";

export type ProviderConfigPatch = {
  baseUrl?: unknown;
  apiKey?: unknown;
  selectedModel?: unknown;
};

export type ProviderConfigMutation = {
  providerId: string;
  custom: boolean;
  provider: ReturnType<typeof sanitizeEntry> | CustomProviderView;
  updates: ProviderPatchUpdate[];
  presetLabel: string;
  modelKnown: boolean;
};

function requireProviderId(providerId: string): void {
  if (!isAiProviderId(providerId)) {
    throw new ServiceError(`Unknown AI provider "${providerId}" — use one of: ${AI_PROVIDER_IDS.join(", ")}, or custom_<providerKey>`);
  }
}

async function validateCustomPatch(patch: ProviderConfigPatch): Promise<void> {
  if (patch.baseUrl !== undefined) {
    const url = String(patch.baseUrl ?? "").trim().replace(/\/+$/, "");
    if (!url || url.length > 500 || !isPublicHttpsUrl(url)) {
      throw new ServiceError("baseUrl is required and must be a public https URL (max 500 characters)");
    }
    try {
      await validatePublicHttpsUrlWithDns(url, "baseUrl");
    } catch (e) {
      throw new ServiceError(e instanceof Error ? e.message : "baseUrl is invalid");
    }
  }
  if (patch.selectedModel !== undefined && String(patch.selectedModel ?? "").trim().length > 200) {
    throw new ServiceError("selectedModel must be at most 200 characters");
  }
  if (patch.apiKey !== undefined && typeof patch.apiKey === "string" && patch.apiKey.trim().length > 500) {
    throw new ServiceError("apiKey must be at most 500 characters");
  }
}

async function validateStaticBaseUrl(patch: ProviderConfigPatch): Promise<void> {
  if (patch.baseUrl === undefined) return;
  const url = String(patch.baseUrl ?? "").trim().replace(/\/+$/, "");
  if (!url) return;
  if (url.length > 500 || !isPublicHttpsUrl(url)) {
    throw new ServiceError("Base URL must be empty or a public https URL (max 500 characters)");
  }
  try {
    await validatePublicHttpsUrlWithDns(url, "Base URL");
  } catch (e) {
    throw new ServiceError(e instanceof Error ? e.message : "Base URL is invalid");
  }
}

function customUpdates(view: CustomProviderView, patch: ProviderConfigPatch): ProviderPatchUpdate[] {
  const updates: ProviderPatchUpdate[] = [];
  if (patch.baseUrl !== undefined) {
    const baseUrl = String(patch.baseUrl ?? "").trim().replace(/\/+$/, "");
    if (baseUrl !== view.baseUrl) updates.push({ field: "baseUrl" });
  }
  if (patch.selectedModel !== undefined) {
    const selectedModel = String(patch.selectedModel ?? "").trim();
    if (selectedModel !== view.selectedModel) updates.push({ field: "selectedModel" });
  }
  if (patch.apiKey !== undefined) {
    const apiKey = typeof patch.apiKey === "string" ? patch.apiKey.trim() : "";
    if (apiKey !== "" || view.hasApiKey) updates.push({ field: "apiKey" });
  }
  return updates;
}

/** Read-only validation/preview used by dry runs and callers that must check before writing. */
export async function previewProviderConfiguration(
  providerId: string,
  patch: ProviderConfigPatch,
): Promise<ProviderConfigMutation> {
  requireProviderId(providerId);
  if (isCustomProviderId(providerId)) {
    const record = await getCustomProviderRecordByProviderId(providerId);
    if (!record) throw new ServiceError("Custom provider not found", 404);
    await validateCustomPatch(patch);
    const view = await getCustomProviderView(record.id);
    if (!view) throw new ServiceError("Custom provider not found", 404);
    return {
      providerId,
      custom: true,
      provider: view,
      updates: customUpdates(view, patch),
      presetLabel: record.displayName,
      modelKnown: true,
    };
  }
  const preset = getAiProvider(providerId);
  if (!preset) throw new ServiceError(`Unknown AI provider "${providerId}"`);
  await validateStaticBaseUrl(patch);
  const { file } = await loadProviderConfigFile();
  const { entry } = getEntry(file, providerId);
  let updates: ProviderPatchUpdate[];
  try {
    updates = applyProviderPatch(entry, patch);
  } catch (e) {
    throw new ServiceError(e instanceof Error ? e.message : "Invalid provider patch");
  }
  return {
    providerId,
    custom: false,
    provider: sanitizeEntry(entry),
    updates,
    presetLabel: preset.vendor,
    modelKnown: patch.selectedModel === undefined || String(patch.selectedModel ?? "").trim() === "" || entry.modelsCache.models.length === 0 || entry.modelsCache.models.some((m) => m.id === String(patch.selectedModel ?? "").trim()),
  };
}

/** Apply one provider configuration change through the shared admin/tool service boundary. */
export async function updateProviderConfiguration(
  providerId: string,
  patch: ProviderConfigPatch,
  actor: ServiceActor,
): Promise<ProviderConfigMutation> {
  requireProviderId(providerId);
  if (isCustomProviderId(providerId)) {
    const record = await getCustomProviderRecordByProviderId(providerId);
    if (!record) throw new ServiceError("Custom provider not found", 404);
    await validateCustomPatch(patch);
    const before = await getCustomProviderView(record.id);
    if (!before) throw new ServiceError("Custom provider not found", 404);
    const updated = await updateCustomProvider(record.id, patch, actor);
    return {
      providerId,
      custom: true,
      provider: updated,
      updates: customUpdates(before, patch),
      presetLabel: record.displayName,
      modelKnown: true,
    };
  }
  const preset = getAiProvider(providerId);
  if (!preset) throw new ServiceError(`Unknown AI provider "${providerId}"`);
  await validateStaticBaseUrl(patch);
  return withProviderConfigLock(async (tx) => {
    const { file } = await loadProviderConfigFile(tx);
    const { entry } = getEntry(file, providerId);
    let updates: ProviderPatchUpdate[];
    try {
      updates = applyProviderPatch(entry, patch);
    } catch (e) {
      throw new ServiceError(e instanceof Error ? e.message : "Invalid provider patch");
    }
    await persistProviderConfigFile(file, tx);
    if (updates.length > 0) {
      await auditLog({
        source: "admin",
        action: "ai_provider_config",
        message: `AI provider config updated for ${preset.vendor}: ${updates.map((u) => u.field).join(", ")} by ${actor.name}`,
        meta: actorMeta(actor, {
          providerId,
          fields: updates.map((u) => u.field),
          apiKeyMask: updates.find((u) => u.field === "apiKey")?.masked ?? null,
        }),
      });
    }
    return {
      providerId,
      custom: false,
      provider: sanitizeEntry(entry),
      updates,
      presetLabel: preset.vendor,
      modelKnown: patch.selectedModel === undefined || String(patch.selectedModel ?? "").trim() === "" || entry.modelsCache.models.length === 0 || entry.modelsCache.models.some((m) => m.id === String(patch.selectedModel ?? "").trim()),
    };
  });
}

/** Remove one provider's stored credential and reset its connection state. */
export async function removeProviderKey(providerId: string, actor: ServiceActor): Promise<ProviderConfigMutation> {
  requireProviderId(providerId);
  if (isCustomProviderId(providerId)) {
    const record = await getCustomProviderRecordByProviderId(providerId);
    if (!record) throw new ServiceError("Custom provider not found", 404);
    const updated = await updateCustomProvider(record.id, { removeApiKey: true }, actor);
    return {
      providerId,
      custom: true,
      provider: updated,
      updates: [{ field: "apiKey", masked: "(removed)" }],
      presetLabel: record.displayName,
      modelKnown: true,
    };
  }
  const preset = getAiProvider(providerId);
  if (!preset) throw new ServiceError(`Unknown AI provider "${providerId}"`);
  return withProviderConfigLock(async (tx) => {
    const { file } = await loadProviderConfigFile(tx);
    const { entry } = getEntry(file, providerId);
    entry.apiKey = "";
    setConnection(entry, "not_connected", "API key removed — connection not verified.");
    await persistProviderConfigFile(file, tx);
    await auditLog({
      source: "admin",
      action: "ai_provider_config",
      message: `API key removed for ${providerId} by ${actor.name}`,
      meta: actorMeta(actor, { providerId, field: "apiKey", apiKeyMask: "(removed)" }),
    });
    return {
      providerId,
      custom: false,
      provider: sanitizeEntry(entry),
      updates: [{ field: "apiKey", masked: "(removed)" }],
      presetLabel: preset.vendor,
      modelKnown: true,
    };
  });
}
