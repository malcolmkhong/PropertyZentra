import { NextRequest, NextResponse } from "next/server";
import { parsePropertyFilters } from "@/lib/property/client/property-filters";
import { queryProperties } from "@/lib/services/property-search";

export const dynamic = "force-dynamic";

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
    const result = await queryProperties(filters);
    return NextResponse.json(result);
  } catch (err) {
    console.error("GET /api/properties failed:", err);
    return NextResponse.json({ error: "Failed to load properties" }, { status: 500 });
  }
}
