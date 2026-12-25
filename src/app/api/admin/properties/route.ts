import { serviceErrorBody } from "@/lib/core/validation";
import { NextRequest, NextResponse } from "next/server";
import { readPagination } from "@/lib/core/pagination";
import type { Prisma } from "@prisma/client";
import { db } from "@/lib/core/db";
import { requireAdminFresh } from "@/lib/auth/server/session";
import { ListingError, PROPERTY_INCLUDE, adminCreateListing } from "@/lib/services/listings";
import { errorMessage } from "@/lib/core/api-client";

/** GET /api/admin/properties?q=&status=&type=&listingType=&page=&pageSize= */
export async function GET(req: NextRequest) {
  const { error } = await requireAdminFresh();
  if (error) return error;

  try {
    const sp = req.nextUrl.searchParams;
    const q = (sp.get("q") ?? "").trim();
    const status = (sp.get("status") ?? "").trim();
    const type = (sp.get("type") ?? "").trim();
    const listingType = (sp.get("listingType") ?? "").trim();
    const { page, pageSize, skip } = readPagination(sp, { defaultPageSize: 20, maxPageSize: 100 });

    const where: Prisma.PropertyWhereInput = {};
    if (q) where.OR = [{ title: { contains: q } }, { address: { contains: q } }];
    if (status) where.status = status;
    if (type) where.propertyType = type;
    if (listingType) where.listingType = listingType;

    const [items, total] = await Promise.all([
      db.property.findMany({
        where,
        orderBy: { postedAt: "desc" },
        skip,
        take: pageSize,
        include: PROPERTY_INCLUDE,
      }),
      db.property.count({ where }),
    ]);
    return NextResponse.json({ items, total, page, pageSize });
  } catch (err) {
    return NextResponse.json(
      { error: errorMessage(err, "Failed to load properties") },
      { status: 500 }
    );
  }
}

/** POST /api/admin/properties — create a listing (rules in src/lib/services/listings.ts). */
export async function POST(req: NextRequest) {
  const { user, error } = await requireAdminFresh();
  if (error) return error;

  try {
    const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
    if (!body) return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
    const created = await adminCreateListing(body, { id: user.id, name: user.name });
    return NextResponse.json({ item: created }, { status: 201 });
  } catch (err) {
    const refused = serviceErrorBody(err);
    if (refused) return NextResponse.json(refused.body, { status: refused.status });
    return NextResponse.json(
      { error: errorMessage(err, "Failed to create property") },
      { status: 500 }
    );
  }
}
