import { NextRequest, NextResponse } from "next/server";
import type { Prisma } from "@prisma/client";
import { db } from "@/lib/core/db";
import { requireAdminFresh } from "@/lib/auth/server/session";
import { errorMessage } from "@/lib/core/api-client";
import { readPagination } from "@/lib/core/pagination";
import { createArea } from "@/lib/services/areas";
import { serviceErrorBody } from "@/lib/services/service-utils";

/** GET /api/admin/areas?q=&state=&page=&pageSize= */
export async function GET(req: NextRequest) {
  const { error } = await requireAdminFresh();
  if (error) return error;

  try {
    const sp = req.nextUrl.searchParams;
    const q = (sp.get("q") ?? "").trim();
    const state = (sp.get("state") ?? "").trim();
    const { page, pageSize, skip } = readPagination(sp, { defaultPageSize: 20, maxPageSize: 100 });

    const where: Prisma.AreaWhereInput = {};
    if (q) where.OR = [{ name: { contains: q } }, { slug: { contains: q } }, { city: { contains: q } }];
    if (state) where.state = state;

    const [items, total, states] = await Promise.all([
      db.area.findMany({
        where,
        orderBy: { name: "asc" },
        skip,
        take: pageSize,
        include: { _count: { select: { properties: true } } },
      }),
      db.area.count({ where }),
      db.area.findMany({ distinct: ["state"], orderBy: { state: "asc" }, select: { state: true } }),
    ]);
    return NextResponse.json({ items, total, page, pageSize, states: states.map((s) => s.state) });
  } catch (err) {
    return NextResponse.json(
      { error: errorMessage(err, "Failed to load areas") },
      { status: 500 }
    );
  }
}

/** POST /api/admin/areas — create an area (rules in src/lib/services/areas.ts). */
export async function POST(req: NextRequest) {
  const { user, error } = await requireAdminFresh();
  if (error) return error;

  try {
    const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
    if (!body) return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
    const created = await createArea(body, { id: user.id, name: user.name });
    return NextResponse.json({ item: created }, { status: 201 });
  } catch (err) {
    const refused = serviceErrorBody(err);
    if (refused) return NextResponse.json(refused.body, { status: refused.status });
    return NextResponse.json({ error: errorMessage(err, "Failed to create area") }, { status: 500 });
  }
}