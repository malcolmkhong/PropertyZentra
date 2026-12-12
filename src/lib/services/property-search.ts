/**
 * Shared property listing query logic.
 * Used by the GET /api/properties and /api/v1/properties routes, the /properties discovery page
 * (server component) and the new-match notifications (services/search-matches.ts), so filters,
 * sorting and pagination behave identically. The URL params are parsed by the pure
 * parsePropertyFilters in src/lib/property/client/property-filters.ts.
 *
 * NOTE: SQLite + Prisma cannot do case-insensitive `contains`, and `reduced`
 * (originalPrice > price) needs a column-vs-column comparison. At this dataset
 * scale (tens of listings) we fetch the candidate set with structured filters
 * and apply q / reduced / psf sorting in memory — predictable and correct.
 */
import type { Prisma } from "@prisma/client";
import { db } from "@/lib/core/db";
import type { PropertyFilters } from "@/lib/property/client/property-filters";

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
  const searchText = filters.q?.toLowerCase();
  if (searchText) {
    items = items.filter(
      (property) =>
        property.title.toLowerCase().includes(searchText) ||
        property.address.toLowerCase().includes(searchText) ||
        (property.city ?? "").toLowerCase().includes(searchText) ||
        (property.area?.name ?? "").toLowerCase().includes(searchText)
    );
  }
  if (filters.reduced) {
    items = items.filter((property) => property.originalPrice != null && property.originalPrice > property.price);
  }

  for (const property of items) property.psf = property.builtUp > 0 ? Math.round(property.price / property.builtUp) : null;

  sortItems(items, filters.sort);
  if (filters.slugs && filters.slugs.length > 0) {
    const slugOrder = new Map(filters.slugs.map((slug, index) => [slug, index]));
    items.sort((a, b) => (slugOrder.get(a.slug) ?? 99) - (slugOrder.get(b.slug) ?? 99));
  }

  const total = items.length;
  const maxPage = Math.max(1, Math.ceil(total / filters.pageSize));
  const page = Math.min(filters.page, maxPage);
  const start = (page - 1) * filters.pageSize;

  return { items: items.slice(start, start + filters.pageSize), total, page, pageSize: filters.pageSize };
}
