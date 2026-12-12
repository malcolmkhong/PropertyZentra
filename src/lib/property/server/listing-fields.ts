/**
 * Shared listing field helpers used by both the admin and agent listing APIs
 * so validation rules never diverge between portals.
 */
import { db } from "@/lib/db";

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

export function num(v: unknown): number | null {
  if (v === null || v === undefined || v === "") return null;
  const n = typeof v === "number" ? v : parseFloat(String(v));
  return Number.isFinite(n) ? n : null;
}
export function int(v: unknown): number | null {
  const n = num(v);
  return n === null ? null : Math.round(n);
}
export function str(v: unknown): string | null {
  if (v === null || v === undefined) return null;
  const s = String(v).trim();
  return s === "" ? null : s;
}
export function slugify(input: string): string {
  return input
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80);
}
export async function uniquePropertySlug(base: string): Promise<string> {
  const root = slugify(base) || "listing";
  let candidate = root;
  let n = 1;
  for (;;) {
    const taken = await db.property.findUnique({ where: { slug: candidate }, select: { id: true } });
    if (!taken) return candidate;
    candidate = `${root}-${++n}`;
  }
}

/** Parse + normalise an image URL list (max 12 entries, absolute or /uploads paths). */
export function parseImageList(input: unknown): string[] {
  if (!Array.isArray(input)) return [];
  return input
    .map((u) => String(u).trim())
    .filter((u) => u.length > 0 && u.length <= 500 && (/^https?:\/\//.test(u) || u.startsWith("/uploads/") || u.startsWith("/images/")))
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
 * error message. Used by agent create/update; admin API keeps its own
 * richer mutation logic (featured, moderation fields).
 */
export function validateListingPayload(body: Record<string, unknown>, defaults: {
  phone?: string | null;
  email?: string | null;
}): ListingValidationResult {
  const title = str(body.title) || "";
  if (title.length < 10 || title.length > 140) {
    return { ok: false, error: "Title must be 10-140 characters." };
  }

  const description = str(body.description) || "";
  if (description.length < 30 || description.length > 8000) {
    return { ok: false, error: "Description must be 30-8000 characters." };
  }

  const listingType = str(body.listingType) || "SALE";
  if (!ALLOWED_LISTING_TYPE.includes(listingType)) {
    return { ok: false, error: "Listing type must be SALE or RENT." };
  }

  const propertyType = str(body.propertyType) || "";
  if (!ALLOWED_PROPERTY_TYPES.includes(propertyType)) {
    return { ok: false, error: "Please choose a valid property type." };
  }

  const price = num(body.price);
  if (price === null || price <= 0 || price > 500_000_000) {
    return { ok: false, error: "Please provide a valid asking price." };
  }

  const bedrooms = int(body.bedrooms);
  const bathrooms = int(body.bathrooms);
  const carParks = int(body.carParks);
  const builtUp = num(body.builtUp);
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

  const tenure = str(body.tenure) || "";
  if (!ALLOWED_TENURE.includes(tenure)) {
    return { ok: false, error: "Tenure must be FREEHOLD, LEASEHOLD or MALAY_RESERVED." };
  }

  const furnish = str(body.furnish);
  if (furnish && !ALLOWED_FURNISH.includes(furnish)) return { ok: false, error: "Invalid furnishing value." };
  const condition = str(body.condition);
  if (condition && !ALLOWED_CONDITION.includes(condition)) return { ok: false, error: "Invalid condition value." };
  const occupancy = str(body.occupancy);
  if (occupancy && !ALLOWED_OCCUPANCY.includes(occupancy)) return { ok: false, error: "Invalid occupancy value." };

  const address = str(body.address) || "";
  if (address.length < 5 || address.length > 300) {
    return { ok: false, error: "Please provide the property address." };
  }

  const areaId = str(body.areaId);
  const projectId = str(body.projectId);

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
      postcode: str(body.postcode),
      city: str(body.city),
      state: str(body.state),
      bedrooms,
      bathrooms,
      carParks,
      builtUp,
      landArea: num(body.landArea),
      floor: int(body.floor),
      totalFloors: int(body.totalFloors),
      tenure,
      furnish,
      condition,
      occupancy,
      facing: str(body.facing),
      maintenanceFee: num(body.maintenanceFee),
      facilities: parseFacilityList(body.facilities),
      images: parseImageList(body.images),
      agentPhone: str(body.agentPhone) ?? defaults.phone ?? null,
      agentWhatsapp: str(body.agentWhatsapp) ?? defaults.phone ?? null,
      agentEmail: str(body.agentEmail) ?? defaults.email ?? null,
    },
  };
}
