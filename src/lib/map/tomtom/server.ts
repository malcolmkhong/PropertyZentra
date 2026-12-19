/**
 * TomTom server module — the only place the TomTom API key is read.
 *
 * The browser never receives the key: the TomTom Maps SDK runs in proxy-credentials
 * mode against our own `/api/map/tomtom/*` route, which injects the key here.
 *
 * The key lives in the `mapProviderApiKey` setting (group "maps", admin-managed).
 * `readTomTomKey` is server-only — never import this file from a client component.
 */
import { db } from "@/lib/core/db";

/** Setting row that holds the TomTom API key. */
export const TOMTOM_API_KEY_SETTING = "mapProviderApiKey";

const KEY_CACHE_MS = 30_000;
const globalKeyCache = globalThis as typeof globalThis & { __propertyzentraTomTomKey?: { value: string; expiresAt: number } | null };

/** The saved TomTom API key, or "" when the admin has not set one; cached briefly so map traffic does not hit the Setting table per request. */
export async function readTomTomKey(): Promise<string> {
  const cached = globalKeyCache.__propertyzentraTomTomKey;
  if (cached && cached.expiresAt > Date.now()) return cached.value;
  const row = await db.setting.findUnique({ where: { key: TOMTOM_API_KEY_SETTING }, select: { value: true } });
  const saved = (row?.value ?? "").trim();
  const value = saved || (process.env.MAP_PROVIDER_API_KEY ?? "").trim();
  globalKeyCache.__propertyzentraTomTomKey = { value, expiresAt: Date.now() + KEY_CACHE_MS };
  return value;
}

/** Drop the cached DB key immediately after an admin saves a new key. */
export function clearTomTomKeyCache(): void {
  globalKeyCache.__propertyzentraTomTomKey = null;
}

/** How long a cached TomTom answer stays fresh, per kind. */
export const TOMTOM_CACHE_TTL = {
  /** real-time flow: short — road conditions move */
  TRAFFIC_FLOW: 15 * 60,
  /** traffic incidents: short */
  TRAFFIC_INCIDENTS: 5 * 60,
  /** routing / travel time: longer — routes are stable */
  ROUTE: 6 * 60 * 60,
  /** search / places: long */
  SEARCH: 24 * 60 * 60,
  /** nearby property POIs: stable, long cache */
  POI: 24 * 60 * 60,
  /** the assembled per-property intelligence bundle */
  PROPERTY_INTELLIGENCE: 30 * 60,
} as const;

export type TomTomCacheKind = keyof typeof TOMTOM_CACHE_TTL;

export async function hasTomTomKey(): Promise<boolean> {
  return (await readTomTomKey()).length > 0;
}

/** Every TomTom request goes through here: key injected server-side, timeout bounded. */
export async function tomtomFetch<T>(
  path: string,
  init: { method?: string; body?: unknown; query?: Record<string, string | number | boolean | undefined> } = {},
): Promise<T> {
  const key = await readTomTomKey();
  if (!key) throw new TomTomError("TomTom API key is not configured", 503);

  const url = new URL(path.startsWith("http") ? path : `https://api.tomtom.com${path.startsWith("/") ? path : `/${path}`}`);
  if (!url.hostname.endsWith("tomtom.com")) throw new TomTomError("Refusing to call a non-TomTom host", 400);
  for (const [name, value] of Object.entries(init.query ?? {})) {
    if (value !== undefined) url.searchParams.set(name, String(value));
  }
  url.searchParams.set("key", key);

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15000);
  try {
    const res = await fetch(url, {
      method: init.method ?? "GET",
      headers: init.body ? { "content-type": "application/json" } : undefined,
      body: init.body ? JSON.stringify(init.body) : undefined,
      signal: controller.signal,
    });
    if (!res.ok) {
      const detail = await res.text().catch(() => "");
      throw new TomTomError(`TomTom ${res.status}: ${detail.slice(0, 200)}`, res.status);
    }
    return (await res.json()) as T;
  } catch (error) {
    if (error instanceof TomTomError) throw error;
    throw new TomTomError(error instanceof Error ? error.message : "TomTom request failed", 502);
  } finally {
    clearTimeout(timer);
  }
}

/** Same as `tomtomFetch`, but for binary vector tiles such as traffic flow PBF. */
export async function tomtomFetchBinary(
  path: string,
  init: { query?: Record<string, string | number | boolean | undefined> } = {},
): Promise<ArrayBuffer> {
  const key = await readTomTomKey();
  if (!key) throw new TomTomError("TomTom API key is not configured", 503);

  const url = new URL(path.startsWith("http") ? path : `https://api.tomtom.com${path.startsWith("/") ? path : `/${path}`}`);
  if (!url.hostname.endsWith("tomtom.com")) throw new TomTomError("Refusing to call a non-TomTom host", 400);
  for (const [name, value] of Object.entries(init.query ?? {})) {
    if (value !== undefined) url.searchParams.set(name, String(value));
  }
  url.searchParams.set("key", key);

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15000);
  try {
    const res = await fetch(url, { signal: controller.signal });
    if (!res.ok) {
      const detail = await res.text().catch(() => "");
      throw new TomTomError(`TomTom ${res.status}: ${detail.slice(0, 200)}`, res.status);
    }
    return await res.arrayBuffer();
  } catch (error) {
    if (error instanceof TomTomError) throw error;
    throw new TomTomError(error instanceof Error ? error.message : "TomTom request failed", 502);
  } finally {
    clearTimeout(timer);
  }
}

export class TomTomError extends Error {
  readonly status: number;
  constructor(message: string, status = 502) {
    super(message);
    this.name = "TomTomError";
    this.status = status;
  }
}

/**
 * Cache key for one request. The parameters are hashed so the row stays small and
 * a changed request never reads a stale answer.
 */
export function tomtomCacheKey(params: unknown): string {
  const json = JSON.stringify(params ?? null);
  let hash = 2166136261;
  for (let i = 0; i < json.length; i += 1) {
    hash ^= json.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(16).padStart(8, "0") + "-" + json.length.toString(16);
}

export type CachedTomTomResult<T> = {
  data: T;
  fetchedAt: Date;
  expiresAt: Date;
  /** false when the answer was served from the cache */
  fresh: boolean;
};

const globalDedupe = globalThis as typeof globalThis & { __propertyzentraTomTomLoads?: Map<string, Promise<unknown>> };
const inflightLoads = globalDedupe.__propertyzentraTomTomLoads ?? new Map<string, Promise<unknown>>();
globalDedupe.__propertyzentraTomTomLoads = inflightLoads;

/**
 * Read a cached TomTom answer; when it is missing or stale, fetch it and store it.
 * Concurrent callers with the same key share one load. A failed fetch falls back
 * to the stale cached answer when one exists.
 */
export async function cachedTomTom<T>(
  kind: TomTomCacheKind,
  scope: string,
  params: unknown,
  load: () => Promise<T>,
): Promise<CachedTomTomResult<T>> {
  const key = tomtomCacheKey(params);
  const row = await db.mapCache.findUnique({ where: { kind_scope_key: { kind, scope, key } } });
  const now = new Date();

  if (row && row.expiresAt.getTime() > now.getTime()) {
    return { data: JSON.parse(row.payload) as T, fetchedAt: row.fetchedAt, expiresAt: row.expiresAt, fresh: true };
  }

  const dedupeKey = `${kind}:${scope}:${key}`;
  const inflight = inflightLoads.get(dedupeKey) as Promise<CachedTomTomResult<T>> | undefined;
  if (inflight) return inflight;

  const task = (async (): Promise<CachedTomTomResult<T>> => {
    try {
      const data = await load();
      const fetchedAt = new Date();
      const expiresAt = new Date(fetchedAt.getTime() + TOMTOM_CACHE_TTL[kind] * 1000);
      await db.mapCache.upsert({
        where: { kind_scope_key: { kind, scope, key } },
        create: { kind, scope, key, payload: JSON.stringify(data), fetchedAt, expiresAt },
        update: { payload: JSON.stringify(data), fetchedAt, expiresAt },
      });
      return { data, fetchedAt, expiresAt, fresh: true };
    } catch (error) {
      if (row) {
        return { data: JSON.parse(row.payload) as T, fetchedAt: row.fetchedAt, expiresAt: row.expiresAt, fresh: false };
      }
      throw error;
    }
  })();

  inflightLoads.set(dedupeKey, task);
  try {
    return await task;
  } finally {
    inflightLoads.delete(dedupeKey);
  }
}

/** Delete expired cache rows (called from the scheduler). */
export async function pruneTomTomCache(): Promise<number> {
  const result = await db.mapCache.deleteMany({ where: { expiresAt: { lt: new Date() } } });
  return result.count;
}
