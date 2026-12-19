/**
 * Property search filters — the URL params of the /properties discovery page, parsed into one
 * PropertyFilters object. Pure (no DB): used on the server by queryProperties
 * (src/lib/services/property-search.ts) and safe to import in client components.
 */
import { splitList } from "@/lib/core/format";

export type RawSearchParams = Record<string, string | string[] | undefined>;

export function firstParam(value: RawSearchParams[string]): string | undefined {
  if (Array.isArray(value)) return value[0];
  return value ?? undefined;
}

export function toPlainParams(rawParams: RawSearchParams): Record<string, string | undefined> {
  const plainParams: Record<string, string | undefined> = {};
  for (const [key, value] of Object.entries(rawParams)) {
    const firstValue = firstParam(value);
    if (firstValue) plainParams[key] = firstValue;
  }
  delete plainParams.page; // pagination components manage `page` themselves
  return plainParams;
}

const VALID_SORTS = new Set(["newest", "price_asc", "price_desc", "psf_asc", "psf_desc", "size_desc"]);
/** Statuses a public visitor can see: live listings and closed listings kept for market reference. */
export const PUBLIC_PROPERTY_STATUSES = ["ACTIVE", "SOLD", "RENTED"] as const;
const VALID_STATUSES = new Set<string>(PUBLIC_PROPERTY_STATUSES);

/** Numeric URL param, or undefined when missing / blank / not a number. */
function numberParam(value: string | undefined): number | undefined {
  if (value == null || value.trim() === "") return undefined;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : undefined;
}

export type PropertyFilters = {
  q?: string;
  area?: string;
  agent?: string;
  project?: string;
  state?: string;
  type?: string;
  listingType?: string;
  minPrice?: number;
  maxPrice?: number;
  beds?: number;
  baths?: number;
  tenure?: string;
  furnish?: string;
  condition?: string;
  minBuiltUp?: number;
  maxBuiltUp?: number;
  parking?: number;
  featured?: boolean;
  reduced?: boolean;
  status?: string[];
  slugs?: string[];
  sort?: string;
  page: number;
  pageSize: number;
};

export function parsePropertyFilters(rawParams: RawSearchParams): PropertyFilters {
  const param = (key: string) => firstParam(rawParams[key]);
  const slugsParam = param("slugs");
  const slugs = slugsParam ? splitList(slugsParam).slice(0, 3) : undefined;
  const statusParam = param("status");
  const status = statusParam
    ? splitList(statusParam)
        .map((value) => value.toUpperCase())
        .filter((value) => VALID_STATUSES.has(value))
    : undefined;
  const sort = param("sort");
  const listingType = param("listingType");

  return {
    q: param("q")?.trim() || undefined,
    area: param("area") || undefined,
    agent: param("agent") || undefined,
    project: param("project")?.trim() || undefined,
    state: param("state") || undefined,
    type: param("type") || undefined,
    listingType: listingType === "SALE" || listingType === "RENT" ? listingType : undefined,
    minPrice: numberParam(param("minPrice")),
    maxPrice: numberParam(param("maxPrice")),
    beds: numberParam(param("beds")) ?? numberParam(param("minBeds")),
    baths: numberParam(param("baths")),
    tenure: param("tenure") || undefined,
    furnish: param("furnish") || undefined,
    condition: param("condition") || undefined,
    minBuiltUp: numberParam(param("minBuiltUp")),
    maxBuiltUp: numberParam(param("maxBuiltUp")),
    parking: numberParam(param("parking")),
    featured: param("featured") === "1",
    reduced: param("reduced") === "1",
    status: status && status.length > 0 ? status : undefined,
    slugs: slugs && slugs.length > 0 ? slugs : undefined,
    sort: sort && VALID_SORTS.has(sort) ? sort : undefined,
    page: Math.max(1, Math.floor(numberParam(param("page")) ?? 1)),
    pageSize: Math.min(60, Math.max(1, Math.floor(numberParam(param("pageSize")) ?? 12))),
  };
}
