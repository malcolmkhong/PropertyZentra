/**
 * [INPUT]: depends on Next.js unstable_cache and revalidateTag
 * [OUTPUT]: exports PUBLIC_CACHE_TAGS, cachedPublicQuery and invalidatePublicCache
 * [POS]: shared cache boundary for public read models; encodes Date values so Prisma payloads survive JSON caching and exposes tag-based invalidation for write services
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */
import { revalidateTag, unstable_cache } from "next/cache";

export const PUBLIC_CACHE_TAGS = {
  settings: "public:settings",
  properties: "public:properties",
  areas: "public:areas",
  projects: "public:projects",
  content: "public:content",
  market: "public:market",
} as const;

export type PublicCacheTag = (typeof PUBLIC_CACHE_TAGS)[keyof typeof PUBLIC_CACHE_TAGS];

const DATE_MARKER = "__pz_public_cache_date__";

function encodeValue(value: unknown): unknown {
  if (value instanceof Date) return { [DATE_MARKER]: value.toISOString() };
  if (Array.isArray(value)) return value.map(encodeValue);
  if (value && typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [key, entry] of Object.entries(value)) out[key] = encodeValue(entry);
    return out;
  }
  return value;
}

function decodeValue(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(decodeValue);
  if (value && typeof value === "object") {
    const record = value as Record<string, unknown>;
    const keys = Object.keys(record);
    if (keys.length === 1 && keys[0] === DATE_MARKER && typeof record[DATE_MARKER] === "string") {
      return new Date(record[DATE_MARKER] as string);
    }
    for (const key of keys) record[key] = decodeValue(record[key]);
  }
  return value;
}

/**
 * Cache a public read query across requests. Arguments are part of the cache key,
 * so filtered or slug-based queries stay isolated. Date values round-trip intact.
 */
export function cachedPublicQuery<A extends unknown[], T>(
  fn: (...args: A) => Promise<T>,
  keyParts: string[],
  options: { revalidate?: number; tags?: PublicCacheTag[] },
): (...args: A) => Promise<T> {
  const cached = unstable_cache(
    async (...args: A) => encodeValue(await fn(...args)),
    keyParts,
    { revalidate: options.revalidate ?? 60, tags: options.tags ?? [] },
  );
  return async (...args: A) => decodeValue(await cached(...args)) as T;
}

/** Expire cached public reads after a write. Safe outside a Next request (scripts, tests). */
export function invalidatePublicCache(...tags: PublicCacheTag[]): void {
  for (const tag of tags) {
    try {
      revalidateTag(tag, { expire: 0 });
    } catch {
      // No request store or cache handler: the TTL still bounds staleness.
    }
  }
}
