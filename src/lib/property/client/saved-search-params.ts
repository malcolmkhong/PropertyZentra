/**
 * Saved searches — the stored form of a /properties search and its readable name. Pure (no DB):
 * the "Save this search" button, the saved-searches service (POST /api/saved-searches) and the
 * new-match notifications (services/search-matches.ts) all use it, so a search is stored, compared
 * and re-run the same way everywhere.
 *
 * Stored form (SavedSearch.query): a JSON object of the /properties FILTER params only (no sort,
 * view or page), keys sorted, empty values dropped, numbers as numbers:
 *   {"area":"cheras","beds":3,"listingType":"SALE","maxPrice":500000,"type":"CONDOMINIUM"}
 */
import { formatRM } from "@/lib/core/format";

/** The /properties URL params that count as filters (sort, view, page and pageSize are not). */
export const SEARCH_FILTER_KEYS = [
  "q", "area", "state", "type", "listingType", "minPrice", "maxPrice", "beds", "baths",
  "tenure", "furnish", "condition", "parking", "minBuiltUp", "maxBuiltUp", "featured", "reduced",
  "agent", "status", "project",
] as const;

const NUMERIC_KEYS = new Set<string>(["minPrice", "maxPrice", "beds", "baths", "parking", "minBuiltUp", "maxBuiltUp"]);
/** Older stored names of the same filters. */
const KEY_ALIASES: Record<string, string> = { carParks: "parking", minBeds: "beds" };

export type SavedSearchParams = Record<string, string | number>;

/** Any params object (URL params, stored JSON) → the stored form; unknown keys and blanks are dropped. */
export function savedSearchParams(input: Record<string, unknown>): SavedSearchParams {
  const out: SavedSearchParams = {};
  for (const [rawKey, value] of Object.entries(input)) {
    const key = KEY_ALIASES[rawKey] ?? rawKey;
    if (!(SEARCH_FILTER_KEYS as readonly string[]).includes(key) || key in out) continue;
    if (typeof value !== "string" && typeof value !== "number" && typeof value !== "boolean") continue;
    const text = String(value).trim();
    if (!text) continue;
    if (NUMERIC_KEYS.has(key)) {
      const n = Number(text);
      if (Number.isFinite(n) && n > 0) out[key] = n;
    } else if (key === "featured" || key === "reduced") {
      if (text === "1" || text === "true") out[key] = "1";
    } else {
      out[key] = text;
    }
  }
  return Object.fromEntries(Object.keys(out).sort().map((key) => [key, out[key]]));
}

/** A stored query (JSON text) → /properties URL params; null when it is not a JSON object. */
export function searchParamsOf(query: string): Record<string, string> | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(query);
  } catch {
    return null;
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return null;
  return Object.fromEntries(Object.entries(savedSearchParams(parsed as Record<string, unknown>)).map(([key, value]) => [key, String(value)]));
}

/** The results page of a search. */
export function searchHref(params: Record<string, string | number>): string {
  const query = new URLSearchParams(Object.entries(params).map(([key, value]) => [key, String(value)])).toString();
  return query ? `/properties?${query}` : "/properties";
}

/** Two searches are the same when their stored forms are equal. */
export function sameSearchKey(params: Record<string, unknown>): string {
  return JSON.stringify(savedSearchParams(params));
}

const TYPE_NOUNS: Record<string, string> = {
  CONDOMINIUM: "Condos", SERVICED_RESIDENCE: "Serviced residences", APARTMENT: "Apartments", TERRACE: "Terrace houses",
  SEMI_DETACHED: "Semi-Ds", BUNGALOW: "Bungalows", TOWNHOUSE: "Townhouses",
};
const NAME_MAX = 60;

/** "mont-kiara" → "Mont Kiara"; a short one-word slug is an acronym ("klcc" → "KLCC", "pj" → "PJ"). */
function placeFromSlug(slug: string): string {
  const words = slug.split(/[-_\s]+/).filter(Boolean);
  if (words.length === 1 && words[0].length <= 4) return words[0].toUpperCase();
  return words.map((word) => word.charAt(0).toUpperCase() + word.slice(1)).join(" ");
}

/**
 * A readable name for a search (≤ 60 characters), e.g. "Condos in Cheras under RM 500k" or
 * "Homes for rent in PJ, 3+ bedrooms". Pass the area's display name when you have it (the filter
 * panel's area list); otherwise the slug is turned into words.
 */
export function suggestSearchName(params: Record<string, unknown>, options: { areaName?: string } = {}): string {
  const p = savedSearchParams(params);
  const text = (key: string) => (typeof p[key] === "string" ? (p[key] as string) : undefined);
  const num = (key: string) => (typeof p[key] === "number" ? (p[key] as number) : undefined);
  const noun = TYPE_NOUNS[text("type") ?? ""] ?? "Homes";
  const deal = text("listingType") === "RENT" ? " for rent" : text("listingType") === "SALE" ? " for sale" : "";
  const place = options.areaName?.trim() || (text("area") ? placeFromSlug(text("area")!) : text("state"));
  const min = num("minPrice");
  const max = num("maxPrice");
  const money = (n: number) => formatRM(n, { compact: true });
  const price = min && max ? ` ${money(min)}–${money(max).replace(/^RM /, "")}` : max ? ` under ${money(max)}` : min ? ` from ${money(min)}` : "";
  const beds = num("beds") ? `, ${num("beds")}+ bedrooms` : "";
  const keyword = text("q") && !place ? ` matching "${text("q")}"` : "";
  const head = `${noun}${deal}${place ? ` in ${place}` : ""}${keyword}`;
  for (const candidate of [`${head}${price}${beds}`, `${head}${price}`, head]) {
    if (candidate.length <= NAME_MAX) return candidate;
  }
  return `${head.slice(0, NAME_MAX - 1)}…`;
}
