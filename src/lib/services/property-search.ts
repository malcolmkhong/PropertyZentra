/**
 * [INPUT]: depends on Prisma tagged SQL, the shared property filter contract, and Postgres Property/Area/Project tables
 * [OUTPUT]: exports PropertyListItem and queryProperties with DB-level filtering, sorting, counting and pagination
 * [POS]: shared public listing query used by discovery pages and API routes; returns page DTOs without loading every matching row into memory
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */
import { Prisma } from "@prisma/client";
import { db } from "@/lib/core/db";
import type { PropertyFilters } from "@/lib/property/client/property-filters";

export type PropertyListItem = Prisma.PropertyGetPayload<{
  include: {
    area: { select: { name: true; slug: true; state: true } };
    project: { select: { name: true; slug: true; floors: true } };
  };
}> & { psf: number | null };

type PropertyRow = Prisma.PropertyGetPayload<object> & {
  areaName: string | null;
  areaSlug: string | null;
  areaState: string | null;
  projectName: string | null;
  projectSlug: string | null;
  projectFloors: number | null;
  totalCount?: number;
};

function likePattern(value: string): string {
  // Escape LIKE metacharacters so search terms match literally (ESCAPE '!' below).
  return `%${value.replace(/!/g, "!!").replace(/%/g, "!%").replace(/_/g, "!_")}%`;
}

function buildWhere(filters: PropertyFilters): Prisma.Sql {
  const conditions: Prisma.Sql[] = [];

  if (filters.slugs && filters.slugs.length > 0) {
    conditions.push(Prisma.sql`p.slug IN (${Prisma.join(filters.slugs)})`);
  } else {
    const statuses = filters.status && filters.status.length > 0 ? filters.status : ["ACTIVE"];
    conditions.push(Prisma.sql`p.status IN (${Prisma.join(statuses)})`);
  }

  if (filters.area) conditions.push(Prisma.sql`a.slug = ${filters.area}`);
  if (filters.state) conditions.push(Prisma.sql`a.state = ${filters.state}`);
  if (filters.agent) conditions.push(Prisma.sql`p."agentId" = ${filters.agent}`);
  if (filters.type) conditions.push(Prisma.sql`p."propertyType" = ${filters.type}`);
  if (filters.listingType) conditions.push(Prisma.sql`p."listingType" = ${filters.listingType}`);
  if (filters.featured) conditions.push(Prisma.sql`p.featured = true`);
  if (filters.minPrice != null) conditions.push(Prisma.sql`p.price >= ${filters.minPrice}`);
  if (filters.maxPrice != null) conditions.push(Prisma.sql`p.price <= ${filters.maxPrice}`);
  if (filters.beds != null && filters.beds > 0) conditions.push(Prisma.sql`p.bedrooms >= ${Math.floor(filters.beds)}`);
  if (filters.baths != null && filters.baths > 0) conditions.push(Prisma.sql`p.bathrooms >= ${Math.floor(filters.baths)}`);
  if (filters.parking != null && filters.parking > 0) conditions.push(Prisma.sql`p."carParks" >= ${Math.floor(filters.parking)}`);
  if (filters.tenure) conditions.push(Prisma.sql`p.tenure = ${filters.tenure}`);
  if (filters.furnish) conditions.push(Prisma.sql`p.furnish = ${filters.furnish}`);
  if (filters.condition) conditions.push(Prisma.sql`p.condition = ${filters.condition}`);
  if (filters.minBuiltUp != null) conditions.push(Prisma.sql`p."builtUp" >= ${filters.minBuiltUp}`);
  if (filters.maxBuiltUp != null) conditions.push(Prisma.sql`p."builtUp" <= ${filters.maxBuiltUp}`);
  if (filters.q) {
    const pattern = likePattern(filters.q);
    conditions.push(
      Prisma.sql`(p.title ILIKE ${pattern} ESCAPE '!' OR p.address ILIKE ${pattern} ESCAPE '!' OR COALESCE(p.city, '') ILIKE ${pattern} ESCAPE '!' OR COALESCE(a.name, '') ILIKE ${pattern} ESCAPE '!')`,
    );
  }
  if (filters.reduced) conditions.push(Prisma.sql`p."originalPrice" IS NOT NULL AND p."originalPrice" > p.price`);

  return conditions.length > 0 ? Prisma.sql`WHERE ${Prisma.join(conditions, " AND ")}` : Prisma.empty;
}

function buildOrder(filters: PropertyFilters): Prisma.Sql {
  if (filters.slugs && filters.slugs.length > 0) {
    const cases = filters.slugs.map((slug, index) => Prisma.sql`WHEN ${slug} THEN ${index}`);
    return Prisma.sql`ORDER BY CASE p.slug ${Prisma.join(cases, " ")} ELSE 99 END ASC, p."postedAt" DESC`;
  }
  switch (filters.sort) {
    case "price_asc":
      return Prisma.sql`ORDER BY p.price ASC, p."postedAt" DESC`;
    case "price_desc":
      return Prisma.sql`ORDER BY p.price DESC, p."postedAt" DESC`;
    case "psf_asc":
      return Prisma.sql`ORDER BY (p.price / NULLIF(p."builtUp", 0)) ASC NULLS LAST, p."postedAt" DESC`;
    case "psf_desc":
      return Prisma.sql`ORDER BY (p.price / NULLIF(p."builtUp", 0)) DESC NULLS LAST, p."postedAt" DESC`;
    case "size_desc":
      return Prisma.sql`ORDER BY p."builtUp" DESC, p."postedAt" DESC`;
    default:
      return Prisma.sql`ORDER BY p."postedAt" DESC`;
  }
}

const FROM_SQL = Prisma.sql`
  FROM "Property" p
  LEFT JOIN "Area" a ON p."areaId" = a.id
  LEFT JOIN "Project" pr ON p."projectId" = pr.id
`;

function toListItem(row: PropertyRow): PropertyListItem {
  const {
    areaName,
    areaSlug,
    areaState,
    projectName,
    projectSlug,
    projectFloors,
    totalCount: _totalCount,
    ...property
  } = row;
  const psf = property.builtUp > 0 ? Math.round(property.price / property.builtUp) : null;
  return {
    ...property,
    psf,
    area: areaName != null && areaSlug != null && areaState != null ? { name: areaName, slug: areaSlug, state: areaState } : null,
    project: projectName != null && projectSlug != null ? { name: projectName, slug: projectSlug, floors: projectFloors } : null,
  };
}

async function fetchPage(filters: PropertyFilters, start: number): Promise<PropertyRow[]> {
  return db.$queryRaw<PropertyRow[]>`
    SELECT p.*, a.name AS "areaName", a.slug AS "areaSlug", a.state AS "areaState",
           pr.name AS "projectName", pr.slug AS "projectSlug", pr.floors AS "projectFloors",
           COUNT(*) OVER()::int AS "totalCount"
    ${FROM_SQL}
    ${buildWhere(filters)}
    ${buildOrder(filters)}
    LIMIT ${filters.pageSize} OFFSET ${start}
  `;
}

export async function queryProperties(
  filters: PropertyFilters,
): Promise<{ items: PropertyListItem[]; total: number; page: number; pageSize: number }> {
  const start = (filters.page - 1) * filters.pageSize;
  let rows = await fetchPage(filters, start);

  // Normal path: window count rides along with the page rows in one round trip.
  if (rows.length > 0) {
    const total = rows[0].totalCount ?? rows.length;
    return { items: rows.map(toListItem), total, page: filters.page, pageSize: filters.pageSize };
  }

  // No rows: either no matches or the requested page is past the last page; clamp like the old loader did.
  const countRows = await db.$queryRaw<{ count: number }[]>`SELECT COUNT(*)::int AS count ${FROM_SQL} ${buildWhere(filters)}`;
  const total = countRows[0]?.count ?? 0;
  const maxPage = Math.max(1, Math.ceil(total / filters.pageSize));
  const page = Math.min(filters.page, maxPage);
  if (total === 0) return { items: [], total, page, pageSize: filters.pageSize };

  if (page !== filters.page) rows = await fetchPage(filters, (page - 1) * filters.pageSize);
  return {
    items: rows.map(toListItem),
    total,
    page,
    pageSize: filters.pageSize,
  };
}
