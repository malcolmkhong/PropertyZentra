import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/core/db";
import { MARKET_STAT_SCOPES } from "@/lib/property/server/listing-fields";

/**
 * GET /api/market-data
 *
 * Public market statistics endpoint (no auth guard required).
 *
 * Query params:
 *  - scope        NATIONAL | STATE | AREA | TYPE (default NATIONAL)
 *  - area         area slug, required when scope=AREA (used as scopeValue)
 *  - value        optional scopeValue filter for STATE (state name) / TYPE (type key) / NATIONAL
 *  - period_from  inclusive lower bound on period string, e.g. "2025-01"
 *  - period_to    inclusive upper bound on period string, e.g. "2025-12"
 *
 * Returns { items, total, scope, scopeValue } with items sorted by period ascending.
 */
export async function GET(req: NextRequest) {
  try {
    const sp = req.nextUrl.searchParams;

    const scope = (sp.get("scope") || "NATIONAL").toUpperCase();
    if (!MARKET_STAT_SCOPES.includes(scope as (typeof MARKET_STAT_SCOPES)[number])) {
      return NextResponse.json(
        { error: "Invalid scope. Must be one of NATIONAL, STATE, AREA, TYPE." },
        { status: 400 },
      );
    }

    const area = sp.get("area");
    const value = sp.get("value");
    const periodFrom = sp.get("period_from");
    const periodTo = sp.get("period_to");

    const where: Record<string, unknown> = { scope };

    let resolvedValue: string | null = null;
    if (scope === "AREA") {
      if (!area) {
        return NextResponse.json(
          { error: "Query param 'area' (area slug) is required when scope=AREA." },
          { status: 400 },
        );
      }
      const exists = await db.area.findUnique({ where: { slug: area }, select: { slug: true, name: true } });
      if (!exists) {
        return NextResponse.json({ error: `Unknown area slug: ${area}` }, { status: 404 });
      }
      resolvedValue = exists.slug;
    } else if (value) {
      resolvedValue = value;
    }
    if (resolvedValue) where.scopeValue = resolvedValue;

    if (periodFrom || periodTo) {
      const period: Record<string, string> = {};
      if (periodFrom) period.gte = periodFrom;
      if (periodTo) period.lte = periodTo;
      where.period = period;
    }

    const items = await db.marketStatistic.findMany({
      where,
      orderBy: [{ period: "asc" }, { scopeValue: "asc" }],
    });

    return NextResponse.json({
      items,
      total: items.length,
      scope,
      ...(resolvedValue ? { scopeValue: resolvedValue } : {}),
    });
  } catch {
    return NextResponse.json({ error: "Failed to load market data." }, { status: 500 });
  }
}
