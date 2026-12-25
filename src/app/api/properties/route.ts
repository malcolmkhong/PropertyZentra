/**
 * [INPUT]: depends on property filter parser, property-search service and public-cache wrapper
 * [OUTPUT]: GET /api/properties returning public property search results with shared 30-second cache entries
 * [POS]: public property search API boundary; validates query params and caches identical filter reads by public properties tag
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */
import { NextRequest, NextResponse } from "next/server";
import { parsePropertyFilters } from "@/lib/property/client/property-filters";
import { queryProperties } from "@/lib/services/property-search";
import { cachedPublicQuery, PUBLIC_CACHE_TAGS } from "@/lib/core/public-cache";

export const dynamic = "force-dynamic";

const queryPublicProperties = cachedPublicQuery(queryProperties, ["public-properties-api"], {
  revalidate: 30,
  tags: [PUBLIC_CACHE_TAGS.properties],
});

/**
 * GET /api/properties
 *
 * Query params: q, area, state, type, listingType, minPrice, maxPrice, beds,
 * baths (minBeds alias), tenure, furnish, condition, minBuiltUp, maxBuiltUp,
 * parking, featured ("1"), reduced ("1"), sort (newest|price_asc|price_desc|
 * psf_asc|psf_desc|size_desc), slugs (comma separated, max 3, any status),
 * status (comma separated; public statuses only), page, pageSize (default 12, capped at 60).
 *
 * Default status filter: ACTIVE. Only public statuses (ACTIVE/SOLD/RENTED) are returned;
 * unpublished listings (PENDING/INACTIVE/REJECTED) are never exposed by this route.
 */
export async function GET(req: NextRequest) {
  try {
    const sp = req.nextUrl.searchParams;
    const raw: Record<string, string | string[] | undefined> = {};
    for (const key of new Set(sp.keys())) {
      const all = sp.getAll(key);
      raw[key] = all.length > 1 ? all : all[0];
    }

    const filters = parsePropertyFilters(raw);
    const result = await queryPublicProperties(filters);
    return NextResponse.json(result);
  } catch (err) {
    console.error("GET /api/properties failed:", err);
    return NextResponse.json({ error: "Failed to load properties" }, { status: 500 });
  }
}
