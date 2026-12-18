/**
 * [INPUT]: depends on admin auth, transaction list/create and public cache invalidation
 * [OUTPUT]: GET and POST admin transaction handlers
 * [POS]: admin transaction route; invalidates the public market cache after creates
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */
import { NextRequest, NextResponse } from "next/server";
import type { Prisma } from "@prisma/client";
import { db } from "@/lib/core/db";
import { requireAdminFresh } from "@/lib/auth/server/session";
import { auditLog } from "@/lib/core/audit";
import { invalidatePublicCache, PUBLIC_CACHE_TAGS } from "@/lib/core/public-cache";
import { errorMessage } from "@/lib/core/api-client";
import { readPagination } from "@/lib/core/pagination";
import { malaysiaDayRange } from "@/lib/core/format";
import { ALLOWED_PROPERTY_TYPES, ALLOWED_TENURE, DEFAULT_MARKET_DATA_SOURCE, intOrNull, numberOrNull, textOrNull } from "@/lib/property/server/listing-fields";

const TX_INCLUDE = {
  area: { select: { name: true, slug: true } },
  project: { select: { name: true } },
} as const;

/** GET /api/admin/transactions?area=&type=&from=&to=&page=&pageSize= */
export async function GET(req: NextRequest) {
  const { error } = await requireAdminFresh();
  if (error) return error;

  try {
    const sp = req.nextUrl.searchParams;
    const areaId = (sp.get("area") ?? "").trim();
    const type = (sp.get("type") ?? "").trim();
    const from = (sp.get("from") ?? "").trim();
    const to = (sp.get("to") ?? "").trim();
    const { page, pageSize, skip } = readPagination(sp, { defaultPageSize: 20, maxPageSize: 100 });

    const where: Prisma.TransactionWhereInput = {};
    if (areaId) where.areaId = areaId;
    if (type) where.propertyType = type;
    // from / to are calendar days (YYYY-MM-DD) in Malaysia time, both inclusive
    const fromDay = malaysiaDayRange(from);
    const toDay = malaysiaDayRange(to);
    if (fromDay || toDay) where.date = { ...(fromDay ? { gte: fromDay.start } : {}), ...(toDay ? { lte: toDay.end } : {}) };

    const [items, total] = await Promise.all([
      db.transaction.findMany({
        where,
        orderBy: { date: "desc" },
        skip,
        take: pageSize,
        include: TX_INCLUDE,
      }),
      db.transaction.count({ where }),
    ]);
    return NextResponse.json({ items, total, page, pageSize });
  } catch (err) {
    return NextResponse.json(
      { error: errorMessage(err, "Failed to load transactions") },
      { status: 500 }
    );
  }
}

/** POST /api/admin/transactions — record a transaction (psf computed from price / size). */
export async function POST(req: NextRequest) {
  const { user, error } = await requireAdminFresh();
  if (error) return error;

  try {
    const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
    if (!body) return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });

    const dateValue = textOrNull(body.date);
    const price = numberOrNull(body.price);
    const size = numberOrNull(body.size);

    const missing = [
      !dateValue && "date",
      price === null && "price",
      size === null && "size",
    ].filter(Boolean) as string[];
    if (missing.length > 0) {
      return NextResponse.json({ error: `Missing required fields: ${missing.join(", ")}` }, { status: 400 });
    }

    const date = new Date(dateValue!);
    if (Number.isNaN(date.getTime())) {
      return NextResponse.json({ error: "Invalid date — expected YYYY-MM-DD" }, { status: 400 });
    }
    if (price! < 0 || size! <= 0) {
      return NextResponse.json({ error: "Price must be non-negative and size must be positive" }, { status: 400 });
    }

    const propertyType = textOrNull(body.propertyType) ?? "CONDOMINIUM";
    if (!ALLOWED_PROPERTY_TYPES.includes(propertyType)) {
      return NextResponse.json({ error: "Invalid property type" }, { status: 400 });
    }
    const tenure = textOrNull(body.tenure);
    if (tenure && !ALLOWED_TENURE.includes(tenure)) {
      return NextResponse.json({ error: "Invalid tenure" }, { status: 400 });
    }

    const areaId = textOrNull(body.areaId);
    if (areaId && !(await db.area.findUnique({ where: { id: areaId } }))) {
      return NextResponse.json({ error: "Area not found" }, { status: 400 });
    }

    const psf = size! > 0 ? price! / size! : 0;

    const created = await db.transaction.create({
      data: {
        date,
        price: price!,
        psf,
        size: size!,
        propertyType,
        tenure,
        bedrooms: intOrNull(body.bedrooms),
        address: textOrNull(body.address),
        projectName: textOrNull(body.projectName),
        areaId: areaId ?? null,
        state: textOrNull(body.state),
        source: textOrNull(body.source) ?? DEFAULT_MARKET_DATA_SOURCE,
        isSample: body.isSample === undefined ? true : Boolean(body.isSample),
      },
      include: TX_INCLUDE,
    });

    await auditLog({ source: "admin", action: "create", message: `Transaction created by ${user.name}`, meta: { id: created.id, date: created.date.toISOString(), price: created.price } });
    invalidatePublicCache(PUBLIC_CACHE_TAGS.market);
    return NextResponse.json({ item: created }, { status: 201 });
  } catch (err) {
    return NextResponse.json(
      { error: errorMessage(err, "Failed to create transaction") },
      { status: 500 }
    );
  }
}
