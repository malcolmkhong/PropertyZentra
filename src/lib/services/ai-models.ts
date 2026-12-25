/**
 * "Fetch models" — refresh one AI provider's model list from its API (pagination handled in
 * syncAiModels), cache it per provider and audit who triggered it. Used by
 * POST /api/admin/ai/models (Settings → AI provider) and the AI assistant's ai_models_fetch tool.
 * Results never contain key material.
 */
import { auditLog } from "@/lib/core/audit";
import { syncAiModels } from "@/lib/ai/runtime";
import { resolveProviderRuntime, sanitizeEntry } from "@/lib/ai/provider-config";
import { AI_PROVIDER_IDS, isAiProviderId } from "@/lib/ai/providers";
import type { ProviderErrorKind } from "@/lib/ai/model-discovery";
import { ServiceError, actorMeta, type ServiceActor } from "./service-utils";

/** HTTP status the route answers with for each discovery failure kind. */
const ERROR_STATUS: Record<ProviderErrorKind, number> = {
  config: 400,
  auth: 401,
  permission: 401,
  rate_limit: 429,
  network: 504,
  server: 502,
  request: 502,
  empty: 502,
};

/** A failed refresh; kind is the machine-readable reason the settings UI explains. */
export class ModelRefreshError extends ServiceError {
  constructor(message: string, readonly kind: ProviderErrorKind) {
    super(message, ERROR_STATUS[kind], { component: "ai:provider" });
  }
}

/** Refresh the model list of providerId (default: the selected provider). Throws ModelRefreshError / ServiceError. */
export async function refreshAiModels(providerId: string | undefined, actor: ServiceActor) {
  if (providerId !== undefined && !isAiProviderId(providerId)) {
    throw new ServiceError(`Unknown AI provider "${providerId}" — use one of: ${AI_PROVIDER_IDS.join(", ")}, or custom_<providerKey>`);
  }
  const result = await syncAiModels(providerId);
  if (!result.ok) throw new ModelRefreshError(result.error, result.kind);
  await auditLog({
    source: "admin",
    action: "ai_models_sync",
    message: `AI models fetched from provider API (${result.pages} page(s)): ${result.count} models by ${actor.name}`,
    meta: actorMeta(actor, {
      providerId: providerId ?? null,
      egressMode: result.egress.mode,
      egressReason: result.egress.reason,
      gatewayId: result.egress.gatewayId ?? null,
      routeCategory: result.egress.routeCategory,
    }),
  });
  // the refreshed per-provider state, so callers can update atomically
  const runtime = await resolveProviderRuntime(providerId);
  return {
    count: result.count,
    pages: result.pages,
    syncedAt: result.syncedAt,
    source: result.source,
    models: result.models,
    egress: result.egress,
    providerId: runtime.preset.id,
    providerLabel: runtime.preset.vendor,
    selectedModel: runtime.selectedModel,
    provider: sanitizeEntry(runtime.entry),
  };
}
