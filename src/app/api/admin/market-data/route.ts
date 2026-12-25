import { NextRequest, NextResponse } from "next/server";
import type { Prisma } from "@prisma/client";
import { db } from "@/lib/core/db";
import { requireAdminFresh } from "@/lib/auth/server/session";
import { errorMessage } from "@/lib/core/api-client";
import { readPagination } from "@/lib/core/pagination";
import { createMarketStatistic } from "@/lib/services/market-data";
import { serviceErrorBody } from "@/lib/core/validation";

/** GET /api/admin/market-data?scope=&scopeValue=&period=&page=&pageSize= */
export async function GET(req: NextRequest) {
  const { error } = await requireAdminFresh();
  if (error) return error;

  try {
    const sp = req.nextUrl.searchParams;
    const scope = (sp.get("scope") ?? "").trim();
    const scopeValue = (sp.get("scopeValue") ?? "").trim();
    const period = (sp.get("period") ?? "").trim();
    const { page, pageSize, skip } = readPagination(sp, { defaultPageSize: 20, maxPageSize: 100 });

    const where: Prisma.MarketStatisticWhereInput = {};
    if (scope) where.scope = scope;
    if (scopeValue) where.scopeValue = { contains: scopeValue };
    if (period) where.period = { contains: period };

    const [items, total] = await Promise.all([
      db.marketStatistic.findMany({
        where,
        orderBy: [{ period: "desc" }, { scope: "asc" }],
        skip,
        take: pageSize,
      }),
      db.marketStatistic.count({ where }),
    ]);
    return NextResponse.json({ items, total, page, pageSize });
  } catch (err) {
    return NextResponse.json(
      { error: errorMessage(err, "Failed to load market data") },
      { status: 500 }
    );
  }
}

/**
 * POST /api/admin/market-data — create a market data point.
 * With ?upsert=1, an existing (period, scope, scopeValue) record is overwritten instead of failing.
 */
export async function POST(req: NextRequest) {
  const { user, error } = await requireAdminFresh();
  if (error) return error;
  try {
    const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
    if (!body) return NextResponse.json({ error: "Invalid JSON body", code: "INVALID_INPUT", stage: "input" }, { status: 400 });
    const upsert = req.nextUrl.searchParams.get("upsert") === "1";
    const item = await createMarketStatistic(body, { id: user.id, name: user.name }, upsert);
    return NextResponse.json({ item, upserted: upsert }, { status: upsert ? 200 : 201 });
  } catch (err) {
    const refused = serviceErrorBody(err);
    if (refused) return NextResponse.json(refused.body, { status: refused.status });
    console.error("POST /api/admin/market-data", err);
    return NextResponse.json({ error: errorMessage(err, "Failed to create market data") }, { status: 500 });
  }
}
