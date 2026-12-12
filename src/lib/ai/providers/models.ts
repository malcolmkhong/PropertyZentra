/** Model metadata: capabilities detection and the saved-models cache shape. Pure, client-safe. */

/** What a model can do — used to show only compatible models for a task */
export type ModelCapability = "text" | "image" | "video" | "audio" | "embedding";

export const MODEL_CAPABILITIES: ModelCapability[] = ["text", "image", "video", "audio", "embedding"];

export type AiModelInfo = {
  id: string;
  label?: string;
  /** USD per 1M prompt tokens (indicative when from registry) */
  promptPrice?: number;
  /** USD per 1M completion tokens (indicative when from registry) */
  completionPrice?: number;
  /** detected from the provider's own metadata or the model id — never assumed complete */
  capabilities?: ModelCapability[];
};

/**
 * Detect a model's capabilities from the provider's own metadata (preferred)
 * and/or the exact model id the provider returned. Conservative: anything
 * unrecognised is treated as text-capable, never silently filtered out.
 */
export function detectModelCapabilities(
  id: string,
  meta?: { outputModalities?: string[]; inputModalities?: string[] },
): ModelCapability[] {
  const caps = new Set<ModelCapability>();
  // Trust the provider's own modality metadata when present
  if (Array.isArray(meta?.outputModalities) && meta.outputModalities.length > 0) {
    for (const m of meta.outputModalities) {
      if (m === "text" || m === "image" || m === "video" || m === "audio") caps.add(m);
    }
    if (meta.inputModalities?.includes("audio")) caps.add("audio");
    if (caps.size > 0) return MODEL_CAPABILITIES.filter((c) => caps.has(c));
  }
  const idl = id.toLowerCase();
  if (/moderation/.test(idl)) return []; // content classifiers are not generation models
  if (/embed(ding)?s?/.test(idl)) caps.add("embedding");
  if (/whisper|\btts\b|speech|realtime|\baudio\b/.test(idl)) caps.add("audio");
  if (/dall-e|dalle|gpt-image|imagen|imagegen|image-generation|flux|stable-|sdxl|\bsd3\b/.test(idl)) caps.add("image");
  if (/\bsora\b|\bveo\b|video|\bkling\b|hunyuan-video/.test(idl)) caps.add("video");
  if (caps.size === 0) caps.add("text");
  return MODEL_CAPABILITIES.filter((c) => caps.has(c));
}

/** Models that can generate text (the platform's only AI task today) */
export function isTextModel(m: AiModelInfo): boolean {
  return !m.capabilities || m.capabilities.length === 0 || m.capabilities.includes("text");
}

/** Count models per capability for the "hidden models" summary line */
export function summarizeCapabilities(models: AiModelInfo[]): Partial<Record<ModelCapability, number>> {
  const out: Partial<Record<ModelCapability, number>> = {};
  for (const m of models) {
    for (const c of m.capabilities ?? ["text" as ModelCapability]) {
      if (c === "text") continue;
      out[c] = (out[c] ?? 0) + 1;
    }
  }
  return out;
}

// ---------------------------------------------------------------------------
// Saved-models cache shape (stored in the aiModelsCache setting as JSON)
// ---------------------------------------------------------------------------

export type AiModelsCache = {
  syncedAt: string | null;
  source: "api" | "static" | null;
  /** preset id the cache was fetched for — caches are only valid per provider */
  providerId: string | null;
  models: AiModelInfo[];
};

export const EMPTY_AI_MODELS_CACHE: AiModelsCache = { syncedAt: null, source: null, providerId: null, models: [] };

export function parseAiModelsCache(raw: string | null | undefined): AiModelsCache {
  if (!raw) return EMPTY_AI_MODELS_CACHE;
  try {
    const parsed = JSON.parse(raw) as Partial<AiModelsCache>;
    if (!Array.isArray(parsed.models)) return EMPTY_AI_MODELS_CACHE;
    return {
      syncedAt: typeof parsed.syncedAt === "string" ? parsed.syncedAt : null,
      source: parsed.source === "api" || parsed.source === "static" ? parsed.source : null,
      providerId: typeof parsed.providerId === "string" ? parsed.providerId : null,
      models: parsed.models
        .filter((m): m is AiModelInfo => !!m && typeof (m as AiModelInfo).id === "string")
        .map((m) => ({
          ...m,
          capabilities: Array.isArray(m.capabilities)
            ? m.capabilities.filter((c): c is ModelCapability => MODEL_CAPABILITIES.includes(c))
            : undefined,
        }))
        .slice(0, 500),
    };
  } catch {
    return EMPTY_AI_MODELS_CACHE;
  }
}

/** Cache scoped to one provider — a cache fetched for another preset is stale */
export function cacheForProvider(cache: AiModelsCache, providerId: string): AiModelsCache {
  return cache.providerId === providerId ? cache : EMPTY_AI_MODELS_CACHE;
}
