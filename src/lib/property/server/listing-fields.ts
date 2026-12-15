/**
 * Shared field rules for listings, projects, areas, transactions and market data, used by the
 * admin and agent APIs, the services and the AI tools so validation never diverges between them.
 */
import { db } from "@/lib/core/db";
import { slugify } from "@/lib/core/format";

export const ALLOWED_LISTING_TYPE = ["SALE", "RENT"];
export const ALLOWED_PROPERTY_TYPES = [
  "CONDOMINIUM",
  "SERVICED_RESIDENCE",
  "APARTMENT",
  "TERRACE",
  "SEMI_DETACHED",
  "BUNGALOW",
  "TOWNHOUSE",
];
export const ALLOWED_TENURE = ["FREEHOLD", "LEASEHOLD", "MALAY_RESERVED"];
export const ALLOWED_FURNISH = ["FULLY_FURNISHED", "PARTLY_FURNISHED", "UNFURNISHED"];
export const ALLOWED_CONDITION = ["NEW", "RENOVATED", "WELL_MAINTAINED", "NEEDS_REFURBISHMENT", "ORIGINAL"];
export const ALLOWED_OCCUPANCY = ["VACANT", "OWNER_OCCUPIED", "TENANT_OCCUPIED"];
/** Statuses an admin may set (REJECTED needs a review note) and verification states. */
export const ALLOWED_STATUS = ["ACTIVE", "PENDING", "SOLD", "RENTED", "INACTIVE", "REJECTED"];
export const ALLOWED_VERIFICATION = ["VERIFIED", "AGENT_SUBMITTED", "UNVERIFIED"];
/** New-development projects (admin projects routes and AI project tools); tenure uses ALLOWED_TENURE. */
export const ALLOWED_PROJECT_TYPES = ["CONDOMINIUM", "APARTMENT", "SERVICED_RESIDENCE", "TOWNHOUSE"];
export const ALLOWED_PROJECT_STATUS = ["ACTIVE", "PENDING", "INACTIVE"];

/** Market statistics (admin market-data routes, public / v1 market-data API, AI market tools). */
export const MARKET_STAT_SCOPES = ["NATIONAL", "STATE", "AREA", "TYPE"] as const;
/** Source recorded on transactions and market statistics when none is given. */
export const DEFAULT_MARKET_DATA_SOURCE = "NAPIC (sample)";
/** Market statistic period: "YYYY-MM". */
export function isMarketPeriod(period: string): boolean {
  return /^\d{4}-\d{2}$/.test(period);
}

/**
 * Everyday words accepted for each choice field, so "Condo", "semi-d" or "partly furnished"
 * land on the stored code. Keys are in choiceKey() form (upper case, words joined by "_").
 */
export const CHOICE_SYNONYMS: Record<string, Record<string, string>> = {
  listingType: { FOR_SALE: "SALE", SELL: "SALE", SELLING: "SALE", BUY: "SALE", SUBSALE: "SALE", FOR_RENT: "RENT", RENTAL: "RENT", LET: "RENT", TO_LET: "RENT", LEASE: "RENT" },
  propertyType: {
    CONDO: "CONDOMINIUM", CONDOMINIUM_UNIT: "CONDOMINIUM",
    SERVICED: "SERVICED_RESIDENCE", SERVICED_APARTMENT: "SERVICED_RESIDENCE", SERVICE_APARTMENT: "SERVICED_RESIDENCE", SERVICE_RESIDENCE: "SERVICED_RESIDENCE", SOHO: "SERVICED_RESIDENCE",
    FLAT: "APARTMENT",
    TERRACE_HOUSE: "TERRACE", TERRACED: "TERRACE", TERRACED_HOUSE: "TERRACE", LINK_HOUSE: "TERRACE", LINKED_HOUSE: "TERRACE",
    SEMI_D: "SEMI_DETACHED", SEMID: "SEMI_DETACHED", SEMI_DETACHED_HOUSE: "SEMI_DETACHED",
    DETACHED: "BUNGALOW", DETACHED_HOUSE: "BUNGALOW",
    TOWN_HOUSE: "TOWNHOUSE",
  },
  tenure: { FREE_HOLD: "FREEHOLD", LEASE_HOLD: "LEASEHOLD", MALAY_RESERVE: "MALAY_RESERVED", MALAY_RESERVE_LAND: "MALAY_RESERVED", MALAY_RESERVED_LAND: "MALAY_RESERVED" },
  furnish: { FULLY: "FULLY_FURNISHED", FURNISHED: "FULLY_FURNISHED", FULL_FURNISHED: "FULLY_FURNISHED", PARTLY: "PARTLY_FURNISHED", PARTIAL: "PARTLY_FURNISHED", PARTIALLY: "PARTLY_FURNISHED", PARTIALLY_FURNISHED: "PARTLY_FURNISHED", SEMI_FURNISHED: "PARTLY_FURNISHED", NOT_FURNISHED: "UNFURNISHED", BARE: "UNFURNISHED" },
  condition: { BRAND_NEW: "NEW", REFURBISHED: "RENOVATED", GOOD: "WELL_MAINTAINED", WELL_KEPT: "WELL_MAINTAINED", MAINTAINED: "WELL_MAINTAINED", NEEDS_RENOVATION: "NEEDS_REFURBISHMENT", NEEDS_REPAIR: "NEEDS_REFURBISHMENT", AS_IS: "ORIGINAL", ORIGINAL_CONDITION: "ORIGINAL" },
  occupancy: { EMPTY: "VACANT", OWNER: "OWNER_OCCUPIED", OWNER_OCCUPY: "OWNER_OCCUPIED", TENANTED: "TENANT_OCCUPIED", TENANT: "TENANT_OCCUPIED", RENTED_OUT: "TENANT_OCCUPIED" },
};

/** "semi-d" -> "SEMI_D", "Fully furnished" -> "FULLY_FURNISHED". */
export function choiceKey(raw: unknown): string {
  return String(raw ?? "").trim().toUpperCase().replace(/[^A-Z0-9]+/g, "_").replace(/^_+|_+$/g, "");
}

/**
 * Map a free-text value onto one of the allowed codes: exact code, same code written with
 * spaces / hyphens / no separators, a listed synonym, or a plural. null = not a valid choice.
 */
export function matchChoice(raw: unknown, allowed: readonly string[], synonyms: Record<string, string> = {}): string | null {
  const key = choiceKey(raw);
  if (!key) return null;
  const compact = (s: string) => s.replace(/_/g, "");
  for (const k of key.endsWith("S") ? [key, key.slice(0, -1)] : [key]) {
    const hit = allowed.find((a) => a === k || compact(a) === compact(k)) ?? synonyms[k];
    if (hit && allowed.includes(hit)) return hit;
  }
  return null;
}

/** The error every portal and AI tool returns for an unknown choice — always lists the valid codes. */
export function invalidChoiceMessage(label: string, raw: unknown, allowed: readonly string[]): string {
  return `Invalid ${label} "${String(raw ?? "")}" — use one of: ${allowed.join(", ")}.`;
}

/** Listing choice fields: allow-list + synonyms + label used in error messages. */
export const LISTING_CHOICES = {
  listingType: { label: "listing type", values: ALLOWED_LISTING_TYPE },
  propertyType: { label: "property type", values: ALLOWED_PROPERTY_TYPES },
  tenure: { label: "tenure", values: ALLOWED_TENURE },
  furnish: { label: "furnishing", values: ALLOWED_FURNISH },
  condition: { label: "condition", values: ALLOWED_CONDITION },
  occupancy: { label: "occupancy", values: ALLOWED_OCCUPANCY },
  status: { label: "status", values: ALLOWED_STATUS },
  verification: { label: "verification", values: ALLOWED_VERIFICATION },
} as const;
export type ListingChoiceField = keyof typeof LISTING_CHOICES;

/** Normalise one listing choice field; empty input gives null (caller decides if it is required). */
export function listingChoice(field: ListingChoiceField, raw: unknown): { value: string | null } | { error: string } {
  if (raw === null || raw === undefined || String(raw).trim() === "") return { value: null };
  const { label, values } = LISTING_CHOICES[field];
  const value = matchChoice(raw, values, CHOICE_SYNONYMS[field]);
  return value ? { value } : { error: invalidChoiceMessage(label, raw, values) };
}

/* ---- Request-body parsers shared by the admin routes, services and AI tools ---- */

/** Number from a JSON / form value (numeric strings accepted); null when blank or not a number. */
export function numberOrNull(v: unknown): number | null {
  if (v === null || v === undefined || v === "") return null;
  const parsed = typeof v === "number" ? v : parseFloat(String(v));
  return Number.isFinite(parsed) ? parsed : null;
}
/** Whole number (rounded) from a JSON / form value; null when blank or not a number. */
export function intOrNull(v: unknown): number | null {
  const parsed = numberOrNull(v);
  return parsed === null ? null : Math.round(parsed);
}
/** Trimmed text; null when missing or blank. */
export function textOrNull(v: unknown): string | null {
  if (v === null || v === undefined) return null;
  const text = String(v).trim();
  return text === "" ? null : text;
}

/** Re-exported so server callers keep one slug rule with the client forms. */
export { slugify };

/** slugify(base) (or `fallback` when that is empty), then slug-2, slug-3 … until `isTaken` says no. */
export async function uniqueSlug(base: string, fallback: string, isTaken: (slug: string) => Promise<boolean>): Promise<string> {
  const root = slugify(base) || fallback;
  let candidate = root;
  let suffix = 1;
  while (await isTaken(candidate)) candidate = `${root}-${++suffix}`;
  return candidate;
}
export function uniquePropertySlug(base: string): Promise<string> {
  return uniqueSlug(base, "listing", async (slug) => !!(await db.property.findUnique({ where: { slug }, select: { id: true } })));
}
export function uniqueProjectSlug(base: string): Promise<string> {
  return uniqueSlug(base, "project", async (slug) => !!(await db.project.findUnique({ where: { slug }, select: { id: true } })));
}
export function uniqueAreaSlug(base: string): Promise<string> {
  return uniqueSlug(base, "area", async (slug) => !!(await db.area.findUnique({ where: { slug }, select: { id: true } })));
}

/** Area amenity columns, each a JSON list of { name, distanceKm } (transit rows also carry a type). */
const AREA_AMENITY_KEYS = ["transit", "education", "shopping", "healthcare", "groceries", "parks"] as const;
type AreaAmenity = { name: string; distanceKm: number | null; type?: string };

/** One amenity list from the admin form / AI tool; null when the field was not sent (leave it unchanged). */
function parseAmenityList(v: unknown): AreaAmenity[] | null {
  if (v === undefined) return null;
  if (!Array.isArray(v)) return [];
  return v
    .map((item) => {
      const fields = (item ?? {}) as Record<string, unknown>;
      return {
        name: textOrNull(fields.name) ?? "",
        distanceKm: numberOrNull(fields.distanceKm),
        ...(fields.type !== undefined ? { type: textOrNull(fields.type) ?? "" } : {}),
      };
    })
    .filter((item) => item.name !== "" || (item.type ?? "") !== "");
}

/**
 * The amenity columns (JSON text) to write from a request body / tool arguments: on "create" every
 * column (an unsent list stored as []), on "update" only the lists that were sent.
 */
export function amenityColumns(source: Record<string, unknown>, mode: "create" | "update"): Partial<Record<(typeof AREA_AMENITY_KEYS)[number], string>> {
  const columns: Partial<Record<(typeof AREA_AMENITY_KEYS)[number], string>> = {};
  for (const key of AREA_AMENITY_KEYS) {
    const list = parseAmenityList(source[key]);
    if (list !== null || mode === "create") columns[key] = JSON.stringify(list ?? []);
  }
  return columns;
}

/** Parse + normalise an image URL list (max 12 entries, absolute or app-managed media paths). */
export function parseImageList(input: unknown): string[] {
  if (!Array.isArray(input)) return [];
  return input
    .map((u) => String(u).trim())
    .filter(
      (u) =>
        u.length > 0 &&
        u.length <= 500 &&
        (/^https?:\/\//.test(u) || u.startsWith("/api/media/") || u.startsWith("/uploads/") || u.startsWith("/images/")),
    )
    .slice(0, 12);
}

/** Parse a facilities list (max 24 short strings). */
export function parseFacilityList(input: unknown): string[] {
  if (!Array.isArray(input)) return [];
  return input
    .map((f) => String(f).trim())
    .filter((f) => f.length > 0 && f.length <= 60)
    .slice(0, 24);
}

export type ListingValidationResult =
  | { ok: true; data: ListingData }
  | { ok: false; error: string };

export type ListingData = {
  title: string;
  description: string;
  listingType: string;
  propertyType: string;
  price: number;
  areaId: string | null;
  projectId: string | null;
  address: string;
  postcode: string | null;
  city: string | null;
  state: string | null;
  bedrooms: number;
  bathrooms: number;
  carParks: number;
  builtUp: number;
  landArea: number | null;
  floor: number | null;
  totalFloors: number | null;
  tenure: string;
  furnish: string | null;
  condition: string | null;
  occupancy: string | null;
  facing: string | null;
  maintenanceFee: number | null;
  facilities: string[];
  images: string[];
  agentPhone: string | null;
  agentWhatsapp: string | null;
  agentEmail: string | null;
};

/**
 * Validate + normalise a listing payload. Returns structured data or an
 * error message. Used for agent create/update (src/lib/services/listings.ts);
 * the admin flow adds featured, moderation and assignment fields there.
 */
export function validateListingPayload(body: Record<string, unknown>, defaults: {
  phone?: string | null;
  email?: string | null;
}): ListingValidationResult {
  const title = textOrNull(body.title) || "";
  if (title.length < 10 || title.length > 140) {
    return { ok: false, error: "Title must be 10-140 characters." };
  }

  const description = textOrNull(body.description) || "";
  if (description.length < 30 || description.length > 8000) {
    return { ok: false, error: "Description must be 30-8000 characters." };
  }

  const choices = {} as Record<"listingType" | "propertyType" | "tenure" | "furnish" | "condition" | "occupancy", string | null>;
  for (const field of ["listingType", "propertyType", "tenure", "furnish", "condition", "occupancy"] as const) {
    const parsed = listingChoice(field, body[field]);
    if ("error" in parsed) return { ok: false, error: parsed.error };
    choices[field] = parsed.value;
  }
  const listingType = choices.listingType ?? "SALE";
  const propertyType = choices.propertyType;
  if (!propertyType) return { ok: false, error: invalidChoiceMessage("property type", "", ALLOWED_PROPERTY_TYPES) };

  const price = numberOrNull(body.price);
  if (price === null || price <= 0 || price > 500_000_000) {
    return { ok: false, error: "Please provide a valid asking price." };
  }

  const bedrooms = intOrNull(body.bedrooms);
  const bathrooms = intOrNull(body.bathrooms);
  const carParks = intOrNull(body.carParks);
  const builtUp = numberOrNull(body.builtUp);
  if (bedrooms === null || bedrooms < 0 || bedrooms > 30) {
    return { ok: false, error: "Bedrooms must be between 0 and 30." };
  }
  if (bathrooms === null || bathrooms < 0 || bathrooms > 30) {
    return { ok: false, error: "Bathrooms must be between 0 and 30." };
  }
  if (carParks === null || carParks < 0 || carParks > 30) {
    return { ok: false, error: "Car parks must be between 0 and 30." };
  }
  if (builtUp === null || builtUp <= 0) {
    return { ok: false, error: "Built-up size (sqft) is required." };
  }

  const tenure = choices.tenure;
  if (!tenure) return { ok: false, error: invalidChoiceMessage("tenure", "", ALLOWED_TENURE) };
  const { furnish, condition, occupancy } = choices;

  const address = textOrNull(body.address) || "";
  if (address.length < 5 || address.length > 300) {
    return { ok: false, error: "Please provide the property address." };
  }

  const areaId = textOrNull(body.areaId);
  const projectId = textOrNull(body.projectId);

  return {
    ok: true,
    data: {
      title,
      description,
      listingType,
      propertyType,
      price,
      areaId,
      projectId,
      address,
      postcode: textOrNull(body.postcode),
      city: textOrNull(body.city),
      state: textOrNull(body.state),
      bedrooms,
      bathrooms,
      carParks,
      builtUp,
      landArea: numberOrNull(body.landArea),
      floor: intOrNull(body.floor),
      totalFloors: intOrNull(body.totalFloors),
      tenure,
      furnish,
      condition,
      occupancy,
      facing: textOrNull(body.facing),
      maintenanceFee: numberOrNull(body.maintenanceFee),
      facilities: parseFacilityList(body.facilities),
      images: parseImageList(body.images),
      agentPhone: textOrNull(body.agentPhone) ?? defaults.phone ?? null,
      agentWhatsapp: textOrNull(body.agentWhatsapp) ?? defaults.phone ?? null,
      agentEmail: textOrNull(body.agentEmail) ?? defaults.email ?? null,
    },
  };
}
