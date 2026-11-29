import { NextRequest, NextResponse } from "next/server";
import type { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { requireAdminFresh } from "@/lib/session";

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
function slugify(input: string): string {
  return input
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80);
}
async function uniqueAreaSlug(base: string): Promise<string> {
  const root = slugify(base) || "area";
  let candidate = root;
  let n = 1;
  for (;;) {
    const taken = await db.area.findUnique({ where: { slug: candidate }, select: { id: true } });
    if (!taken) return candidate;
    candidate = `${root}-${++n}`;
  }
}
async function audit(action: string, message: string, meta: Record<string, unknown>) {
  await db.systemLog.create({
    data: { level: "AUDIT", source: "admin", action, message, meta: JSON.stringify(meta) },
  });
}

/** Amenity list sent by the admin form: [{ name, distanceKm }] (transit also has type). */
function amenityList(v: unknown): { name: string; distanceKm: number | null; type?: string }[] | null {
  if (v === undefined) return null;
  if (!Array.isArray(v)) return [];
  return v
    .map((item) => {
      const obj = (item ?? {}) as Record<string, unknown>;
      return {
        name: str(obj.name) ?? "",
        distanceKm: num(obj.distanceKm),
        ...(obj.type !== undefined ? { type: str(obj.type) ?? "" } : {}),
      };
    })
    .filter((item) => item.name !== "" || (item.type ?? "") !== "");
}

/** GET /api/admin/areas?q=&state=&page=&pageSize= */
export async function GET(req: NextRequest) {
  const { error } = await requireAdminFresh();
  if (error) return error;

  try {
    const sp = req.nextUrl.searchParams;
    const q = (sp.get("q") ?? "").trim();
    const state = (sp.get("state") ?? "").trim();
    const page = Math.max(1, parseInt(sp.get("page") ?? "1", 10) || 1);
    const pageSize = Math.min(100, Math.max(1, parseInt(sp.get("pageSize") ?? "20", 10) || 20));

    const where: Prisma.AreaWhereInput = {};
    if (q) where.OR = [{ name: { contains: q } }, { slug: { contains: q } }, { city: { contains: q } }];
    if (state) where.state = state;

    const [items, total, states] = await Promise.all([
      db.area.findMany({
        where,
        orderBy: { name: "asc" },
        skip: (page - 1) * pageSize,
        take: pageSize,
        include: { _count: { select: { properties: true } } },
      }),
      db.area.count({ where }),
      db.area.findMany({ distinct: ["state"], orderBy: { state: "asc" }, select: { state: true } }),
    ]);
    return NextResponse.json({ items, total, page, pageSize, states: states.map((s) => s.state) });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to load areas" },
      { status: 500 }
    );
  }
}

/** POST /api/admin/areas — create an area. */
export async function POST(req: NextRequest) {
  const { user, error } = await requireAdminFresh();
  if (error) return error;

  try {
    const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
    if (!body) return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });

    const name = str(body.name);
    const state = str(body.state);
    const city = str(body.city);
    const description = str(body.description);
    const latitude = num(body.latitude);
    const longitude = num(body.longitude);

    const missing = [
      !name && "name",
      !state && "state",
      !city && "city",
      !description && "description",
      latitude === null && "latitude",
      longitude === null && "longitude",
    ].filter(Boolean) as string[];
    if (missing.length > 0) {
      return NextResponse.json({ error: `Missing required fields: ${missing.join(", ")}` }, { status: 400 });
    }

    const slugInput = str(body.slug);
    const slug = slugInput ? await uniqueAreaSlug(slugInput) : await uniqueAreaSlug(name!);

    const created = await db.area.create({
      data: {
        slug,
        name: name!,
        state: state!,
        city: city!,
        district: str(body.district),
        postcode: str(body.postcode),
        description: description!,
        latitude: latitude!,
        longitude: longitude!,
        image: str(body.image),
        medianPrice: num(body.medianPrice),
        medianPsf: num(body.medianPsf),
        avgRentPsf: num(body.avgRentPsf),
        rentalYield: num(body.rentalYield),
        yoyGrowth: num(body.yoyGrowth),
        volume12m: int(body.volume12m),
        transit: JSON.stringify(amenityList(body.transit) ?? []),
        education: JSON.stringify(amenityList(body.education) ?? []),
        shopping: JSON.stringify(amenityList(body.shopping) ?? []),
        healthcare: JSON.stringify(amenityList(body.healthcare) ?? []),
        groceries: JSON.stringify(amenityList(body.groceries) ?? []),
        parks: JSON.stringify(amenityList(body.parks) ?? []),
      },
    });

    await audit("create", `Area created by ${user.name}`, { id: created.id, name: created.name, slug: created.slug });
    return NextResponse.json({ item: created }, { status: 201 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to create area" },
      { status: 500 }
    );
  }
}
