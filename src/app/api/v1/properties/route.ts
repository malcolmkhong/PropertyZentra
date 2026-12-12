import { NextRequest, NextResponse } from "next/server";
import { parsePropertyFilters } from "@/lib/property/client/property-filters";
import { queryProperties } from "@/lib/services/property-search";

export const dynamic = "force-dynamic";

/**
 * GET /api/v1/properties — public property search (scope: properties:read).
 *
 * Auth, paywall, scopes and rate limiting are enforced by the central gate
 * (src/proxy.ts) — this handler contains business logic only.
 *
 * Query params mirror the site search: q, area, state, type, listingType,
 * minPrice, maxPrice, beds, baths, tenure, furnish, condition, minBuiltUp,
 * maxBuiltUp, parking, featured, reduced, sort, status, page, pageSize.
 * Default status filter: ACTIVE. Envelope: { data: { items }, meta: {...} }.
 */
export async function GET(req: NextRequest) {
  try {
    const sp = req.nextUrl.searchParams;
    const raw: Record<string, string | string[] | undefined> = {};
    for (const key of new Set(sp.keys())) {
      const all = sp.getAll(key);
      raw[key] = all.length > 1 ? all : all[0];
    }

    const result = await queryProperties(parsePropertyFilters(raw));
    return NextResponse.json({
      data: { items: result.items },
      meta: { total: result.total, page: result.page, pageSize: result.pageSize },
    });
  } catch (err) {
    console.error("GET /api/v1/properties failed:", err);
    return NextResponse.json(
      { error: { code: "INTERNAL_ERROR", message: "Failed to load properties." } },
      { status: 500 },
    );
  }
}
