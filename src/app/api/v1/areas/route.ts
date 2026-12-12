import { NextRequest, NextResponse } from "next/server";
import { readPagination } from "@/lib/core/pagination";
import { Prisma } from "@prisma/client";
import { db } from "@/lib/core/db";

export const dynamic = "force-dynamic";

/**
 * GET /api/v1/areas — public area directory (scope: areas:read).
 * Auth/paywall/scopes enforced by the central gate; business logic only here.
 *
 * Query params: q (name/city search), state, page (default 1), pageSize (default 50, max 100).
 */
export async function GET(req: NextRequest) {
  try {
    const sp = req.nextUrl.searchParams;
    const q = sp.get("q")?.trim();
    const state = sp.get("state")?.trim();
    const { page, pageSize, skip } = readPagination(sp, { defaultPageSize: 50, maxPageSize: 100 });

    const where: Prisma.AreaWhereInput = {};
    if (state) where.state = state;
    if (q) {
      where.OR = [
        { name: { contains: q } },
        { city: { contains: q } },
        { district: { contains: q } },
      ];
    }

    const [items, total] = await Promise.all([
      db.area.findMany({
        where,
        orderBy: [{ state: "asc" }, { name: "asc" }],
        skip,
        take: pageSize,
        select: {
          slug: true,
          name: true,
          state: true,
          city: true,
          district: true,
          postcode: true,
          latitude: true,
          longitude: true,
          image: true,
          medianPrice: true,
          medianPsf: true,
          avgRentPsf: true,
          rentalYield: true,
          yoyGrowth: true,
          volume12m: true,
        },
      }),
      db.area.count({ where }),
    ]);

    return NextResponse.json({
      data: { items },
      meta: { total, page, pageSize },
    });
  } catch (err) {
    console.error("GET /api/v1/areas failed:", err);
    return NextResponse.json(
      { error: { code: "INTERNAL_ERROR", message: "Failed to load areas." } },
      { status: 500 },
    );
  }
}
