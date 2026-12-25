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
import { errorMessage } from "@/lib/core/api-client";
import { readPagination } from "@/lib/core/pagination";
import { malaysiaDayRange } from "@/lib/core/format";
import { createTransaction } from "@/lib/services/market-data";
import { serviceErrorBody } from "@/lib/core/validation";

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
    if (!body) return NextResponse.json({ error: "Invalid JSON body", code: "INVALID_INPUT", stage: "input" }, { status: 400 });
    const item = await createTransaction(body, { id: user.id, name: user.name });
    return NextResponse.json({ item }, { status: 201 });
  } catch (err) {
    const refused = serviceErrorBody(err);
    if (refused) return NextResponse.json(refused.body, { status: refused.status });
    console.error("POST /api/admin/transactions", err);
    return NextResponse.json({ error: errorMessage(err, "Failed to create transaction") }, { status: 500 });
  }
}
