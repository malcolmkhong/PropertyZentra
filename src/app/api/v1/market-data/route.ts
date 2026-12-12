import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/core/db";
import { MARKET_STAT_SCOPES } from "@/lib/property/server/listing-fields";

export const dynamic = "force-dynamic";


/**
 * GET /api/v1/market-data — public market statistics (scope: market-data:read).
 * Auth/paywall/scopes enforced by the central gate; business logic only here.
 *
 * Query params: scope (NATIONAL|STATE|AREA|TYPE, default NATIONAL), area (slug,
 * required when scope=AREA), value, period_from, period_to.
 */
export async function GET(req: NextRequest) {
  try {
    const sp = req.nextUrl.searchParams;

    const scope = (sp.get("scope") || "NATIONAL").toUpperCase();
    if (!MARKET_STAT_SCOPES.includes(scope as (typeof MARKET_STAT_SCOPES)[number])) {
      return NextResponse.json(
        {
          error: {
            code: "INVALID_SCOPE",
            message: "Invalid scope. Must be one of NATIONAL, STATE, AREA, TYPE.",
          },
        },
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
          {
            error: {
              code: "MISSING_PARAM",
              message: "Query param 'area' (area slug) is required when scope=AREA.",
            },
          },
          { status: 400 },
        );
      }
      const exists = await db.area.findUnique({
        where: { slug: area },
        select: { slug: true, name: true },
      });
      if (!exists) {
        return NextResponse.json(
          { error: { code: "NOT_FOUND", message: `Unknown area slug: ${area}` } },
          { status: 404 },
        );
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
      data: {
        items,
        scope,
        ...(resolvedValue ? { scopeValue: resolvedValue } : {}),
      },
      meta: { total: items.length },
    });
  } catch (err) {
    console.error("GET /api/v1/market-data failed:", err);
    return NextResponse.json(
      { error: { code: "INTERNAL_ERROR", message: "Failed to load market data." } },
      { status: 500 },
    );
  }
}
