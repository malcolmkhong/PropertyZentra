import { NextRequest, NextResponse } from "next/server";
import type { Prisma } from "@prisma/client";
import { db } from "@/lib/core/db";
import { invalidatePublicCache, PUBLIC_CACHE_TAGS } from "@/lib/core/public-cache";
import { requireAdminFresh } from "@/lib/auth/server/session";
import { auditLog } from "@/lib/core/audit";
import { errorMessage } from "@/lib/core/api-client";
import { readPagination } from "@/lib/core/pagination";
import { DEFAULT_MARKET_DATA_SOURCE, MARKET_STAT_SCOPES, intOrNull, isMarketPeriod, numberOrNull, textOrNull } from "@/lib/property/server/listing-fields";

type StatData = {
  period: string;
  scope: string;
  scopeValue: string;
  medianPrice: number;
  medianPsf: number;
  volume: number;
  yoyChange: number | null;
  source: string;
  verified: boolean;
};

/** Validate + normalize the core statistic payload. Returns { data } or { error: NextResponse }. */
function parseStatBody(body: Record<string, unknown>): { data?: StatData; error?: NextResponse } {
  const period = textOrNull(body.period);
  const scope = textOrNull(body.scope);
  const scopeValue = textOrNull(body.scopeValue);
  const medianPrice = numberOrNull(body.medianPrice);
  const medianPsf = numberOrNull(body.medianPsf);
  const volume = intOrNull(body.volume);

  const missing = [
    !period && "period",
    !scope && "scope",
    !scopeValue && "scopeValue",
    medianPrice === null && "medianPrice",
    medianPsf === null && "medianPsf",
    volume === null && "volume",
  ].filter(Boolean) as string[];
  if (missing.length > 0) {
    return { error: NextResponse.json({ error: `Missing required fields: ${missing.join(", ")}` }, { status: 400 }) };
  }
  if (!isMarketPeriod(period!)) {
    return { error: NextResponse.json({ error: "Invalid period — expected YYYY-MM (e.g. 2025-06)" }, { status: 400 }) };
  }
  if (!(MARKET_STAT_SCOPES as readonly string[]).includes(scope!)) {
    return { error: NextResponse.json({ error: "Invalid scope" }, { status: 400 }) };
  }
  if (medianPrice! < 0 || medianPsf! < 0 || volume! < 0) {
    return { error: NextResponse.json({ error: "Median price, psf and volume cannot be negative" }, { status: 400 }) };
  }

  return {
    data: {
      period: period!,
      scope: scope!,
      scopeValue: scopeValue!,
      medianPrice: medianPrice!,
      medianPsf: medianPsf!,
      volume: volume!,
      yoyChange: numberOrNull(body.yoyChange),
      source: textOrNull(body.source) ?? DEFAULT_MARKET_DATA_SOURCE,
      verified: Boolean(body.verified),
    },
  };
}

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
    if (!body) return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });

    const parsed = parseStatBody(body);
    if (parsed.error || !parsed.data) return parsed.error!;
    const data = parsed.data;

    const upsert = req.nextUrl.searchParams.get("upsert") === "1";
    const uniqueKey = { period_scope_scopeValue: { period: data.period, scope: data.scope, scopeValue: data.scopeValue } };

    let item;
    if (upsert) {
      item = await db.marketStatistic.upsert({
        where: uniqueKey,
        update: {
          medianPrice: data.medianPrice,
          medianPsf: data.medianPsf,
          volume: data.volume,
          yoyChange: data.yoyChange,
          source: data.source,
          verified: data.verified,
        },
        create: data,
      });
      await auditLog({ source: "admin", action: "update", message: `Market data upserted by ${user.name}`, meta: { id: item.id, period: data.period, scope: data.scope, scopeValue: data.scopeValue } });
    } else {
      try {
        item = await db.marketStatistic.create({ data });
      } catch (e) {
        if (typeof e === "object" && e !== null && "code" in e && (e as { code?: string }).code === "P2002") {
          return NextResponse.json(
            { error: "A record for this period, scope and scope value already exists. Enable upsert to overwrite it." },
            { status: 409 }
          );
        }
        throw e;
      }
      await auditLog({ source: "admin", action: "create", message: `Market data created by ${user.name}`, meta: { id: item.id, period: data.period, scope: data.scope, scopeValue: data.scopeValue } });
    }

    invalidatePublicCache(PUBLIC_CACHE_TAGS.market, PUBLIC_CACHE_TAGS.areas, PUBLIC_CACHE_TAGS.content);
    return NextResponse.json({ item, upserted: upsert }, { status: upsert ? 200 : 201 });
  } catch (err) {
    return NextResponse.json(
      { error: errorMessage(err, "Failed to create market data") },
      { status: 500 }
    );
  }
}
