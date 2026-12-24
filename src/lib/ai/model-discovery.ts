/**
 * [INPUT]: depends on provider preset/model types, core fetch error helper and AI error redaction
 * [OUTPUT]: exports listProviderModels, ProviderErrorKind and DiscoveryResult for OpenAI/Anthropic-compatible model listing
 * [POS]: server-only model discovery layer; syncAiModels persists its result into the provider's cache and custom discovery endpoints
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 *
 * Server-only model discovery against provider APIs. Error text is redacted before it reaches admin UI or persistence.
 */
import { errorMessage } from "@/lib/core/api-client";
import { redactAiError } from "@/lib/ai/errors";
import { classifyAiError } from "@/lib/ai/error-taxonomy";
import { withBoundedRetry } from "@/lib/ai/retry";
import { safeFetch } from "@/lib/ai/url-safety";

import {
  detectModelCapabilities,
  providerAuthHeaders,
  providerStrategy,
  type AiFlavor,
  type AiModelInfo,
  type AiProviderPreset,
} from "@/lib/ai/providers";

export type ProviderErrorKind =
  | "config" // local configuration incomplete (no key / no base url / endpoint unsupported)
  | "auth" // invalid or unknown API key
  | "permission" // valid key, but not allowed to list models
  | "rate_limit" // 429
  | "network" // DNS / timeout / connection refused
  | "server" // 5xx provider outage
  | "request" // malformed request / 404 / other 4xx
  | "empty"; // provider reachable but returned nothing usable

const PAGE_LIMIT = 100;
const MAX_PAGES = 40;
const MAX_MODELS = 500;
const REQUEST_TIMEOUT_MS = 15_000;

function fetchWithTimeout(url: string, init: RequestInit, timeoutMs = REQUEST_TIMEOUT_MS): Promise<Response> {
  const controller = new AbortController();
  const abortTimer = setTimeout(() => controller.abort(), timeoutMs);
  return safeFetch(url, { ...init, signal: controller.signal }).finally(() => clearTimeout(abortTimer));
}

function readApiError(body: unknown, status: number): string {
  if (body && typeof body === "object") {
    const errorBody = body as { error?: unknown; message?: unknown };
    if (typeof errorBody.error === "string") return errorBody.error;
    if (typeof errorBody.message === "string") return errorBody.message;
    if (errorBody.error && typeof errorBody.error === "object") {
      const errorField = errorBody.error as { message?: unknown; type?: unknown };
      if (typeof errorField.message === "string") return errorField.message;
      if (typeof errorField.type === "string") return errorField.type;
    }
  }
  return `HTTP ${status}`;
}

function classifyHttpError(status: number, detail: string): { kind: ProviderErrorKind; message: string } {
  switch (status) {
    case 401:
      return { kind: "auth", message: `Invalid API key — the provider rejected authentication (HTTP 401: ${detail})` };
    case 403:
      return { kind: "permission", message: `Permission denied — this API key is not allowed to list models (HTTP 403: ${detail})` };
    case 429:
      return { kind: "rate_limit", message: `Rate limited by the provider (HTTP 429: ${detail}) — wait a moment and refresh again` };
    case 404:
      return { kind: "request", message: `Model listing endpoint not found (HTTP 404: ${detail}) — check the base URL for this provider` };
    default:
      if (status >= 500) return { kind: "server", message: `Provider outage (HTTP ${status}: ${detail}) — try again later` };
      return { kind: "request", message: `Provider rejected the listing request (HTTP ${status}: ${detail})` };
  }
}

type RawModel = {
  id?: unknown;
  name?: unknown;
  display_name?: unknown;
  type?: unknown;
  owned_by?: unknown;
  pricing?: unknown;
  architecture?: { output_modalities?: unknown; input_modalities?: unknown; modality?: unknown };
};

function metaFromRaw(item: RawModel): { outputModalities?: string[]; inputModalities?: string[] } | undefined {
  const arch = item.architecture;
  if (!arch || typeof arch !== "object") return undefined;
  const output = Array.isArray(arch.output_modalities)
    ? arch.output_modalities.filter((m): m is string => typeof m === "string")
    : undefined;
  const input = Array.isArray(arch.input_modalities)
    ? arch.input_modalities.filter((m): m is string => typeof m === "string")
    : undefined;
  if (!output && !input && typeof arch.modality === "string") {
    // OpenRouter's compact form: "text+image->text"
    const [inPart, outPart] = arch.modality.split("->");
    return {
      inputModalities: inPart?.split("+").filter(Boolean),
      outputModalities: outPart?.split("+").filter(Boolean),
    };
  }
  return output || input ? { outputModalities: output, inputModalities: input } : undefined;
}

function parsePage(providerId: string, json: unknown): { models: AiModelInfo[] } {
  const data = (json as { data?: RawModel[] })?.data;
  const list = Array.isArray(data) ? data : [];
  const models: AiModelInfo[] = [];
  for (const item of list) {
    if (!item || typeof item.id !== "string" || !item.id) continue;
    const m: AiModelInfo = { id: item.id };
    if (typeof item.display_name === "string" && item.display_name && item.display_name !== item.id) m.label = item.display_name;
    else if (typeof item.name === "string" && item.name && item.name !== item.id && !item.name.startsWith("models/")) m.label = item.name;
    const strategy = providerStrategy(providerId);
    if (strategy.parseModelPricing) {
      const pricing = strategy.parseModelPricing(item.pricing);
      if (pricing) {
        m.promptPrice = pricing.prompt;
        m.completionPrice = pricing.completion;
      }
    }
    m.capabilities = detectModelCapabilities(item.id, metaFromRaw(item));
    models.push(m);
  }
  return { models };
}

function buildHeaders(flavor: AiFlavor, apiKey: string, providerId: string): Record<string, string> {
  const headers: Record<string, string> = { Accept: "application/json", ...providerAuthHeaders(providerId, apiKey, flavor) };
  if (flavor === "anthropic") headers["anthropic-version"] = "2023-06-01";
  Object.assign(headers, providerStrategy(providerId).discoveryHeaders);
  return headers;
}

async function fetchOnePage(
  url: string,
  headers: Record<string, string>,
): Promise<{ ok: true; json: unknown } | { ok: false; kind: ProviderErrorKind; message: string }> {
  const attemptOnce = async (): Promise<{ ok: true; json: unknown } | { ok: false; kind: ProviderErrorKind; message: string }> => {
    let res: Response;
    try {
      res = await fetchWithTimeout(url, { method: "GET", headers });
    } catch (e) {
      const aborted = e instanceof Error && (e.name === "AbortError" || /aborted/i.test(e.message));
      const msg = errorMessage(e, "network error");
      return {
        ok: false,
        kind: "network",
        message: aborted
          ? `Network error — provider endpoint did not respond within ${REQUEST_TIMEOUT_MS / 1000}s (timeout)`
          : `Network error — could not reach provider endpoint (${redactAiError(msg)})`,
      };
    }
    const json: unknown = await res.json().catch(() => null);
    if (!res.ok) {
      const classified = classifyHttpError(res.status, redactAiError(readApiError(json, res.status)));
      return { ok: false, kind: classified.kind, message: classified.message };
    }
    return { ok: true, json };
  };
  // Bounded retry policy: discovery/listing is a safe idempotent read; retry only transient categories once.
  return withBoundedRetry(attemptOnce, {
    attempts: 2,
    delayMs: 900,
    shouldRetry: (result) => !result.ok && classifyAiError(result.message).retryable,
  });
}

export type DiscoveryResult =
  | { ok: true; models: AiModelInfo[]; fetchedAt: string; pages: number }
  | { ok: false; kind: ProviderErrorKind; message: string };

/**
 * Fetch ALL models the provider offers for the given credentials, following
 * cursor pagination until exhausted (OpenAI `after` / Anthropic `after_id`).
 */
export async function listProviderModels(args: {
  preset: AiProviderPreset;
  flavor: AiFlavor;
  apiKey: string;
  baseUrl: string;
  /** Effective gateway route for discovery when egress policy selected the gateway. */
  egress?: { baseUrl: string; modelsPath: string; headers?: Record<string, string> };
}): Promise<DiscoveryResult> {
  const { preset, flavor, apiKey, baseUrl, egress } = args;
  if (preset.discovery === "static") {
    // Fixed catalogue declared in the registry (no listing API to call)
    const models = preset.knownModels.map((m) => ({ ...m, capabilities: m.capabilities ?? (["text"] as const) }));
    return { ok: true, models, fetchedAt: new Date().toISOString(), pages: 0 };
  }
  if (preset.discovery === "none" || !preset.modelsPath) {
    return {
      ok: false,
      kind: "config",
      message: `${preset.vendor} does not expose a model listing API — enter the model id manually (their docs list current ids)`,
    };
  }
  if (!baseUrl) {
    return { ok: false, kind: "config", message: `Complete the base URL for ${preset.vendor} first` };
  }
  if (preset.requiresApiKey && !apiKey) {
    return { ok: false, kind: "config", message: `Add the ${preset.vendor} API key first` };
  }

  const headers = { ...buildHeaders(flavor, apiKey, preset.id), ...(egress?.headers ?? {}) };
  const effectiveModelsPath = (egress?.modelsPath ?? preset.modelsPath ?? "").replace(/^\/+/, "");
  const basePath = `${(egress?.baseUrl ?? baseUrl).replace(/\/+$/, "")}/${effectiveModelsPath}`;
  const firstUrl = egress ? basePath : preset.modelsUrl?.trim() || basePath;
  const collected: AiModelInfo[] = [];
  let cursor: string | null = null;
  let pages = 0;

  while (pages < MAX_PAGES && collected.length < MAX_MODELS) {
    const url = new URL(firstUrl);
    url.searchParams.set("limit", String(PAGE_LIMIT));
    if (cursor) {
      if (flavor === "anthropic") url.searchParams.set("after_id", cursor);
      else url.searchParams.set("after", cursor);
    }
    const page = await fetchOnePage(url.toString(), headers);
    if (!page.ok) return { ok: false, kind: page.kind, message: page.message };
    const { models } = parsePage(preset.id, page.json);
    collected.push(...models.slice(0, MAX_MODELS - collected.length));
    pages += 1;
    const meta = page.json as { has_more?: unknown; last_id?: unknown };
    const hasMore = meta.has_more === true;
    const lastId = typeof meta.last_id === "string" && meta.last_id ? meta.last_id : models[models.length - 1]?.id ?? null;
    if (!hasMore || !lastId || models.length === 0) break;
    cursor = lastId;
  }

  if (collected.length === 0) {
    return { ok: false, kind: "empty", message: `${preset.vendor} returned an empty model list for this account` };
  }
  // Preserve exact provider ids; stable order for the dropdown
  collected.sort((a, b) => a.id.localeCompare(b.id));
  const seen = new Set<string>();
  const unique = collected.filter((m) => (seen.has(m.id) ? false : (seen.add(m.id), true)));
  return { ok: true, models: unique, fetchedAt: new Date().toISOString(), pages };
}
