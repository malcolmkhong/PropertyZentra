/**
 * [INPUT]: depends on Node crypto and the incoming TomTom proxy request
 * [OUTPUT]: exports bounded response cache, ETag creation and singleflight upstream loading
 * [POS]: server-only request-management layer for /api/map/tomtom; reduces repeated upstream calls
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */
import { createHash } from "node:crypto";

export type CachedProxyResponse = {
  status: number;
  contentType: string;
  body: Buffer;
  etag: string;
  fetchedAt: number;
  expiresAt: number;
  staleUntil: number;
  cacheControl: string;
};

type Store = {
  responses: Map<string, CachedProxyResponse>;
  inflight: Map<string, Promise<CachedProxyResponse>>;
};

const globalStore = globalThis as typeof globalThis & { __propertyzentraTomTomProxyCache?: Store };
const store: Store = globalStore.__propertyzentraTomTomProxyCache ?? {
  responses: new Map(),
  inflight: new Map(),
};
globalStore.__propertyzentraTomTomProxyCache = store;

/** Bounded per instance: old entries are evicted before memory grows without limit. */
const MAX_ENTRIES = 400;

function evictIfNeeded(): void {
  if (store.responses.size <= MAX_ENTRIES) return;
  const oldest = [...store.responses.entries()].sort((a, b) => a[1].fetchedAt - b[1].fetchedAt);
  for (const [key] of oldest.slice(0, store.responses.size - MAX_ENTRIES)) store.responses.delete(key);
}

export function proxyCacheKey(pathname: string, searchParams: URLSearchParams): string {
  const pairs = [...searchParams.entries()]
    .filter(([name]) => name !== "key" && name.toLowerCase() !== "apikey")
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([name, value]) => `${name}=${value}`);
  return `${pathname}?${pairs.join("&")}`;
}

export type CachePolicy = { freshSeconds: number; staleSeconds: number };

export function proxyCachePolicy(pathname: string, contentType: string): CachePolicy {
  if (pathname.includes("/assets/")) return { freshSeconds: 7 * 24 * 3600, staleSeconds: 30 * 24 * 3600 };
  if (pathname.includes("/traffic/services/")) return { freshSeconds: 30, staleSeconds: 5 * 60 };
  if (pathname.includes("/routing/")) return { freshSeconds: 6 * 3600, staleSeconds: 24 * 3600 };
  if (pathname.includes("/search/")) return { freshSeconds: 24 * 3600, staleSeconds: 7 * 24 * 3600 };
  // Basemap vector tiles and styles are versioned and static for a given style.
  // Panning/zooming back to the same area must not call TomTom again.
  if (pathname.includes("/maps/orbis/")) return { freshSeconds: 24 * 3600, staleSeconds: 7 * 24 * 3600 };
  if (contentType.includes("json")) return { freshSeconds: 3600, staleSeconds: 24 * 3600 };
  return { freshSeconds: 300, staleSeconds: 3600 };
}

function cacheControl(policy: CachePolicy): string {
  return `public, max-age=${policy.freshSeconds}, s-maxage=${policy.freshSeconds}, stale-while-revalidate=${policy.staleSeconds}`;
}

export function getFreshProxyResponse(key: string): CachedProxyResponse | null {
  const row = store.responses.get(key);
  if (!row) return null;
  if (row.expiresAt > Date.now()) return row;
  return null;
}

export function getStaleProxyResponse(key: string): CachedProxyResponse | null {
  const row = store.responses.get(key);
  if (!row || row.expiresAt > Date.now()) return null;
  if (row.staleUntil <= Date.now()) return null;
  return row;
}

export function notModified(entry: CachedProxyResponse, ifNoneMatch: string | null): boolean {
  return Boolean(ifNoneMatch && ifNoneMatch === entry.etag);
}

/** Only one upstream request per cache key, even when many users pan into the same area. */
export async function loadProxyResponse(
  key: string,
  policy: CachePolicy,
  load: () => Promise<{ status: number; contentType: string; body: Buffer }>,
): Promise<CachedProxyResponse> {
  const existing = store.inflight.get(key);
  if (existing) return existing;

  const task = (async () => {
    const upstream = await load();
    const now = Date.now();
    const entry: CachedProxyResponse = {
      ...upstream,
      etag: `"${createHash("sha256").update(upstream.body).digest("hex").slice(0, 32)}"`,
      fetchedAt: now,
      expiresAt: now + policy.freshSeconds * 1000,
      staleUntil: now + (policy.freshSeconds + policy.staleSeconds) * 1000,
      cacheControl: cacheControl(policy),
    };
    store.responses.set(key, entry);
    evictIfNeeded();
    return entry;
  })();

  store.inflight.set(key, task);
  try {
    return await task;
  } finally {
    store.inflight.delete(key);
  }
}

export function clearProxyCache(): void {
  store.responses.clear();
  store.inflight.clear();
}

export function refreshStaleResponse(key: string, entry: CachedProxyResponse, _policy: CachePolicy): void {
  const now = Date.now();
  // A failed refresh must never promote stale data back to fresh; keep it stale and retry shortly.
  store.responses.set(key, {
    ...entry,
    expiresAt: Math.min(entry.expiresAt, now),
    staleUntil: Math.max(entry.staleUntil, now + 60_000),
  });
}
