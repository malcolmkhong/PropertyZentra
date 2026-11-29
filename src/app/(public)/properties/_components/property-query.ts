import type { Prisma } from "@prisma/client";
import { db } from "@/lib/db";

/**
 * Shared property listing query logic.
 * Used by BOTH the GET /api/properties route and the /properties discovery page
 * (server component) so filters, sorting and pagination behave identically.
 *
 * NOTE: SQLite + Prisma cannot do case-insensitive `contains`, and `reduced`
 * (originalPrice > price) needs a column-vs-column comparison. At this dataset
 * scale (tens of listings) we fetch the candidate set with structured filters
 * and apply q / reduced / psf sorting in memory — predictable and correct.
 */

export type RawSearchParams = Record<string, string | string[] | undefined>;

export function firstParam(v: RawSearchParams[string]): string | undefined {
  if (Array.isArray(v)) return v[0];
  return v ?? undefined;
}

export function toPlainParams(sp: RawSearchParams): Record<string, string | undefined> {
  const out: Record<string, string | undefined> = {};
  for (const [k, v] of Object.entries(sp)) {
    const s = firstParam(v);
    if (s) out[k] = s;
  }
  delete out.page; // pagination components manage `page` themselves
  return out;
}

const VALID_SORTS = new Set(["newest", "price_asc", "price_desc", "psf_asc", "psf_desc", "size_desc"]);
const VALID_STATUSES = new Set(["ACTIVE", "PENDING", "SOLD", "RENTED", "INACTIVE"]);

function num(v: string | undefined): number | undefined {
  if (v == null || v.trim() === "") return undefined;
  const n = Number(v);
  return Number.isFinite(n) ? n : undefined;
}

export type PropertyFilters = {
  q?: string;
  area?: string;
  agent?: string;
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

export function parsePropertyFilters(sp: RawSearchParams): PropertyFilters {
  const slugsRaw = firstParam(sp.slugs);
  const slugs = slugsRaw
    ? slugsRaw.split(",").map((s) => s.trim()).filter(Boolean).slice(0, 3)
    : undefined;
  const statusRaw = firstParam(sp.status);
  const status = statusRaw
    ? statusRaw.split(",").map((s) => s.trim().toUpperCase()).filter((s) => VALID_STATUSES.has(s))
    : undefined;
  const sort = firstParam(sp.sort);
  const listingType = firstParam(sp.listingType);

  return {
    q: firstParam(sp.q)?.trim() || undefined,
    area: firstParam(sp.area) || undefined,
    agent: firstParam(sp.agent) || undefined,
    state: firstParam(sp.state) || undefined,
    type: firstParam(sp.type) || undefined,
    listingType: listingType === "SALE" || listingType === "RENT" ? listingType : undefined,
    minPrice: num(firstParam(sp.minPrice)),
    maxPrice: num(firstParam(sp.maxPrice)),
    beds: num(firstParam(sp.beds)) ?? num(firstParam(sp.minBeds)),
    baths: num(firstParam(sp.baths)),
    tenure: firstParam(sp.tenure) || undefined,
    furnish: firstParam(sp.furnish) || undefined,
    condition: firstParam(sp.condition) || undefined,
    minBuiltUp: num(firstParam(sp.minBuiltUp)),
    maxBuiltUp: num(firstParam(sp.maxBuiltUp)),
    parking: num(firstParam(sp.parking)),
    featured: firstParam(sp.featured) === "1",
    reduced: firstParam(sp.reduced) === "1",
    status: status && status.length > 0 ? status : undefined,
    slugs: slugs && slugs.length > 0 ? slugs : undefined,
    sort: sort && VALID_SORTS.has(sort) ? sort : undefined,
    page: Math.max(1, Math.floor(num(firstParam(sp.page)) ?? 1)),
    pageSize: Math.min(60, Math.max(1, Math.floor(num(firstParam(sp.pageSize)) ?? 12))),
  };
}

export type PropertyListItem = Prisma.PropertyGetPayload<{
  include: {
    area: { select: { name: true; slug: true; state: true } };
    project: { select: { name: true; slug: true; floors: true } };
  };
}> & { psf: number | null };

function sortItems(items: PropertyListItem[], sort: string | undefined) {
  switch (sort) {
    case "price_asc":
      items.sort((a, b) => a.price - b.price);
      break;
    case "price_desc":
      items.sort((a, b) => b.price - a.price);
      break;
    case "psf_asc":
      items.sort((a, b) => (a.psf ?? Number.POSITIVE_INFINITY) - (b.psf ?? Number.POSITIVE_INFINITY));
      break;
    case "psf_desc":
      items.sort((a, b) => (b.psf ?? Number.NEGATIVE_INFINITY) - (a.psf ?? Number.NEGATIVE_INFINITY));
      break;
    case "size_desc":
      items.sort((a, b) => b.builtUp - a.builtUp);
      break;
    default:
      items.sort((a, b) => new Date(b.postedAt).getTime() - new Date(a.postedAt).getTime());
  }
}

export async function queryProperties(
  filters: PropertyFilters
): Promise<{ items: PropertyListItem[]; total: number; page: number; pageSize: number }> {
  const where: Prisma.PropertyWhereInput = {};

  // Compare fetches by slug: allow any status. Normal browsing: ACTIVE only,
  // or an explicit status list via the `status` param.
  if (filters.slugs && filters.slugs.length > 0) {
    where.slug = { in: filters.slugs };
  } else {
    where.status = filters.status && filters.status.length > 0 ? { in: filters.status } : "ACTIVE";
  }

  const areaWhere: Prisma.AreaWhereInput = {};
  if (filters.area) areaWhere.slug = filters.area;
  if (filters.state) areaWhere.state = filters.state;
  if (Object.keys(areaWhere).length > 0) where.area = areaWhere;

  // Deep-link from the agent directory (/agents → "View listings")
  if (filters.agent) where.agentId = filters.agent;

  if (filters.type) where.propertyType = filters.type;
  if (filters.listingType) where.listingType = filters.listingType;
  if (filters.featured) where.featured = true;
  if (filters.minPrice != null || filters.maxPrice != null) {
    where.price = {
      ...(filters.minPrice != null ? { gte: filters.minPrice } : {}),
      ...(filters.maxPrice != null ? { lte: filters.maxPrice } : {}),
    };
  }
  if (filters.beds != null && filters.beds > 0) where.bedrooms = { gte: Math.floor(filters.beds) };
  if (filters.baths != null && filters.baths > 0) where.bathrooms = { gte: Math.floor(filters.baths) };
  if (filters.parking != null && filters.parking > 0) where.carParks = { gte: Math.floor(filters.parking) };
  if (filters.tenure) where.tenure = filters.tenure;
  if (filters.furnish) where.furnish = filters.furnish;
  if (filters.condition) where.condition = filters.condition;
  if (filters.minBuiltUp != null || filters.maxBuiltUp != null) {
    where.builtUp = {
      ...(filters.minBuiltUp != null ? { gte: filters.minBuiltUp } : {}),
      ...(filters.maxBuiltUp != null ? { lte: filters.maxBuiltUp } : {}),
    };
  }

  const rows = (await db.property.findMany({
    where,
    include: {
      area: { select: { name: true, slug: true, state: true } },
      project: { select: { name: true, slug: true, floors: true } },
    },
  })) as PropertyListItem[];

  // In-memory refinement (case-insensitive q; reduced = column comparison).
  let items = rows;
  const q = filters.q?.toLowerCase();
  if (q) {
    items = items.filter(
      (p) =>
        p.title.toLowerCase().includes(q) ||
        p.address.toLowerCase().includes(q) ||
        (p.city ?? "").toLowerCase().includes(q) ||
        (p.area?.name ?? "").toLowerCase().includes(q)
    );
  }
  if (filters.reduced) {
    items = items.filter((p) => p.originalPrice != null && p.originalPrice > p.price);
  }

  for (const p of items) p.psf = p.builtUp > 0 ? Math.round(p.price / p.builtUp) : null;

  sortItems(items, filters.sort);
  if (filters.slugs && filters.slugs.length > 0) {
    const order = new Map(filters.slugs.map((s, i) => [s, i]));
    items.sort((a, b) => (order.get(a.slug) ?? 99) - (order.get(b.slug) ?? 99));
  }

  const total = items.length;
  const maxPage = Math.max(1, Math.ceil(total / filters.pageSize));
  const page = Math.min(filters.page, maxPage);
  const start = (page - 1) * filters.pageSize;

  return { items: items.slice(start, start + filters.pageSize), total, page, pageSize: filters.pageSize };
}
