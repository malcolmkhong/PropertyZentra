import { NextRequest, NextResponse } from "next/server";
import type { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { requireAdminFresh } from "@/lib/session";

const ALLOWED_PROPERTY_TYPES = [
  "CONDOMINIUM",
  "SERVICED_RESIDENCE",
  "APARTMENT",
  "TERRACE",
  "SEMI_DETACHED",
  "BUNGALOW",
  "TOWNHOUSE",
];

function num(v: unknown): number | null {
  if (v === null || v === undefined || v === "") return null;
  const n = typeof v === "number" ? v : parseFloat(String(v));
  return Number.isFinite(n) ? n : null;
}
function int(v: unknown): number | null {
  const n = num(v);
  return n === null ? null : Math.round(n);
}
function str(v: unknown): string | null {
  if (v === null || v === undefined) return null;
  const s = String(v).trim();
  return s === "" ? null : s;
}
async function audit(action: string, message: string, meta: Record<string, unknown>) {
  await db.systemLog.create({
    data: { level: "AUDIT", source: "admin", action, message, meta: JSON.stringify(meta) },
  });
}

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
    const page = Math.max(1, parseInt(sp.get("page") ?? "1", 10) || 1);
    const pageSize = Math.min(100, Math.max(1, parseInt(sp.get("pageSize") ?? "20", 10) || 20));

    const where: Prisma.TransactionWhereInput = {};
    if (areaId) where.areaId = areaId;
    if (type) where.propertyType = type;
    const dateFilter: { gte?: Date; lte?: Date } = {};
    if (from) {
      const d = new Date(from);
      if (!Number.isNaN(d.getTime())) dateFilter.gte = d;
    }
    if (to) {
      const d = new Date(to);
      if (!Number.isNaN(d.getTime())) dateFilter.lte = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1);
    }
    if (dateFilter.gte || dateFilter.lte) where.date = dateFilter;

    const [items, total] = await Promise.all([
      db.transaction.findMany({
        where,
        orderBy: { date: "desc" },
        skip: (page - 1) * pageSize,
        take: pageSize,
        include: TX_INCLUDE,
      }),
      db.transaction.count({ where }),
    ]);
    return NextResponse.json({ items, total, page, pageSize });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to load transactions" },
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

    const dateValue = str(body.date);
    const price = num(body.price);
    const size = num(body.size);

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

    const propertyType = str(body.propertyType) ?? "CONDOMINIUM";
    if (!ALLOWED_PROPERTY_TYPES.includes(propertyType)) {
      return NextResponse.json({ error: "Invalid property type" }, { status: 400 });
    }

    const areaId = str(body.areaId);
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
        tenure: str(body.tenure),
        bedrooms: int(body.bedrooms),
        address: str(body.address),
        projectName: str(body.projectName),
        areaId: areaId ?? null,
        state: str(body.state),
        source: str(body.source) ?? "NAPIC (sample)",
        isSample: body.isSample === undefined ? true : Boolean(body.isSample),
      },
      include: TX_INCLUDE,
    });

    await audit("create", `Transaction created by ${user.name}`, { id: created.id, date: created.date.toISOString(), price: created.price });
    return NextResponse.json({ item: created }, { status: 201 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to create transaction" },
      { status: 500 }
    );
  }
}
