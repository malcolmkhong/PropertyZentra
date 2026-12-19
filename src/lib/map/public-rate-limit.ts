/**
 * [INPUT]: depends on map route requests only
 * [OUTPUT]: exports allowMapRequest for public /api/map/traffic and /api/map/poi throttling
 * [POS]: small in-process per-IP limiter protecting public map feed routes from abuse
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */
const WINDOW_MS = 60_000;
const LIMIT = 120;
const MAX_KEYS = 2_000;

type Store = { hits: Map<string, number[]> };
const globalStore = globalThis as typeof globalThis & { __propertyzentraPublicMapRate?: Store };
const store: Store = globalStore.__propertyzentraPublicMapRate ?? { hits: new Map() };
globalStore.__propertyzentraPublicMapRate = store;

export function allowMapRequest(req: Request, limit = LIMIT): { allowed: boolean; retryAfterSec: number } {
  const forwarded = req.headers.get("x-forwarded-for");
  const key = forwarded?.split(",")[0]?.trim() || req.headers.get("x-real-ip")?.trim() || "unknown";
  const now = Date.now();
  if (store.hits.size > MAX_KEYS) {
    for (const [existing, hits] of store.hits) {
      if (hits.length === 0 || now - hits[hits.length - 1] > WINDOW_MS) store.hits.delete(existing);
      if (store.hits.size <= MAX_KEYS) break;
    }
  }
  const recent = (store.hits.get(key) ?? []).filter((time) => now - time < WINDOW_MS);
  if (recent.length >= limit) {
    store.hits.set(key, recent);
    return { allowed: false, retryAfterSec: Math.max(1, Math.ceil((WINDOW_MS - (now - recent[0])) / 1000)) };
  }
  recent.push(now);
  store.hits.set(key, recent);
  return { allowed: true, retryAfterSec: 0 };
}
