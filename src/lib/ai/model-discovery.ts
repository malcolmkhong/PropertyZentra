/**
 * Server-only model discovery against provider APIs.
 *
 * Provider-specific list adapters (OpenAI chat-completions protocol vs
 * Anthropic messages protocol) with cursor pagination, per-request timeouts
 * and ONE retry on transient failures. Response parsing preserves the exact
 * model ids returned by the provider and enriches each entry with capability
 * detection (text / image / video / audio / embedding) derived from the
 * provider's own metadata or the model id.
 *
 * Errors are classified so the UI can distinguish: authentication, permission,
 * rate limits, network failures and provider outages. Error messages never
 * contain credential material.
 */
import {
  detectModelCapabilities,
  normalizeOpenRouterPricing,
  type AiFlavor,
  type AiModelInfo,
  type AiProviderPreset,
} from "@/lib/ai-providers";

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
  const t = setTimeout(() => controller.abort(), timeoutMs);
  return fetch(url, { ...init, signal: controller.signal }).finally(() => clearTimeout(t));
}

function readApiError(body: unknown, status: number): string {
  if (body && typeof body === "object") {
    const b = body as { error?: unknown; message?: unknown };
    if (typeof b.error === "string") return b.error;
    if (typeof b.message === "string") return b.message;
    if (b.error && typeof b.error === "object") {
      const e = b.error as { message?: unknown; type?: unknown };
      if (typeof e.message === "string") return e.message;
      if (typeof e.type === "string") return e.type;
    }
  }
  return `HTTP ${status}`;
}

/** Classify a thrown error message (adapter errors embed the HTTP status) */
export function classifyProviderErrorMessage(message: string): ProviderErrorKind {
  if (/\bHTTP 401\b/.test(message)) return "auth";
  if (/\bHTTP 403\b/.test(message)) return "permission";
  if (/\bHTTP 429\b/.test(message)) return "rate_limit";
  if (/HTTP 5\d\d/.test(message)) return "server";
  if (/Could not reach|network|ENOTFOUND|ECONNREFUSED|timed out|timeout|aborted/i.test(message)) return "network";
  return "request";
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
    if (providerId === "openrouter") {
      const pricing = normalizeOpenRouterPricing(item.pricing);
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
  const headers: Record<string, string> = { Accept: "application/json" };
  if (flavor === "anthropic") {
    headers["x-api-key"] = apiKey;
    headers["anthropic-version"] = "2023-06-01";
  } else {
    headers.Authorization = `Bearer ${apiKey}`;
  }
  if (providerId === "openrouter") headers["X-Title"] = "RumahIQ";
  return headers;
}

async function fetchOnePage(
  url: string,
  headers: Record<string, string>,
): Promise<{ ok: true; json: unknown } | { ok: false; kind: ProviderErrorKind; message: string }> {
  let res: Response;
  try {
    res = await fetchWithTimeout(url, { method: "GET", headers });
  } catch (e) {
    const aborted = e instanceof Error && (e.name === "AbortError" || /aborted/i.test(e.message));
    const msg = e instanceof Error ? e.message : "network error";
    return {
      ok: false,
      kind: "network",
      message: aborted
        ? `Network error — ${url} did not respond within ${REQUEST_TIMEOUT_MS / 1000}s (timeout)`
        : `Network error — could not reach ${url} (${msg})`,
    };
  }
  const json: unknown = await res.json().catch(() => null);
  if (!res.ok) {
    const c = classifyHttpError(res.status, readApiError(json, res.status));
    // One automatic retry for transient problems (rate limit / outage)
    if (c.kind === "rate_limit" || c.kind === "server") {
      await new Promise((r) => setTimeout(r, 900));
      let retryRes: Response;
      try {
        retryRes = await fetchWithTimeout(url, { method: "GET", headers });
      } catch {
        return { ok: false, kind: c.kind, message: c.message };
      }
      const retryJson: unknown = await retryRes.json().catch(() => null);
      if (!retryRes.ok) {
        const rc = classifyHttpError(retryRes.status, readApiError(retryJson, retryRes.status));
        return { ok: false, kind: rc.kind, message: rc.message };
      }
      return { ok: true, json: retryJson };
    }
    return { ok: false, kind: c.kind, message: c.message };
  }
  return { ok: true, json };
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
}): Promise<DiscoveryResult> {
  const { preset, flavor, apiKey, baseUrl } = args;
  if (preset.isBuiltin || preset.discovery === "static") {
    // Platform-built-in provider: the fixed model is the platform itself, not a hardcoded catalogue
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

  const headers = buildHeaders(flavor, apiKey, preset.id);
  const basePath = `${baseUrl.replace(/\/+$/, "")}/${preset.modelsPath.replace(/^\/+/, "")}`;
  const collected: AiModelInfo[] = [];
  let cursor: string | null = null;
  let pages = 0;

  while (pages < MAX_PAGES && collected.length < MAX_MODELS) {
    const url = new URL(basePath);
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
