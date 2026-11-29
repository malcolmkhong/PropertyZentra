import { NextRequest, NextResponse } from "next/server";
import type { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { requireAdminFresh } from "@/lib/session";

const ALLOWED_TYPES = ["CONDOMINIUM", "APARTMENT", "SERVICED_RESIDENCE", "TOWNHOUSE"];
const ALLOWED_TENURE = ["FREEHOLD", "LEASEHOLD", "MALAY_RESERVED"];
const ALLOWED_STATUS = ["ACTIVE", "PENDING", "INACTIVE"];

const PROJECT_INCLUDE = {
  area: { select: { name: true, slug: true } },
} as const;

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
async function uniqueProjectSlug(base: string): Promise<string> {
  const root = slugify(base) || "project";
  let candidate = root;
  let n = 1;
  for (;;) {
    const taken = await db.project.findUnique({ where: { slug: candidate }, select: { id: true } });
    if (!taken) return candidate;
    candidate = `${root}-${++n}`;
  }
}
async function audit(action: string, message: string, meta: Record<string, unknown>) {
  await db.systemLog.create({
    data: { level: "AUDIT", source: "admin", action, message, meta: JSON.stringify(meta) },
  });
}

/** GET /api/admin/projects?q=&status=&type=&page=&pageSize= */
export async function GET(req: NextRequest) {
  const { error } = await requireAdminFresh();
  if (error) return error;

  try {
    const sp = req.nextUrl.searchParams;
    const q = (sp.get("q") ?? "").trim();
    const status = (sp.get("status") ?? "").trim();
    const type = (sp.get("type") ?? "").trim();
    const page = Math.max(1, parseInt(sp.get("page") ?? "1", 10) || 1);
    const pageSize = Math.min(100, Math.max(1, parseInt(sp.get("pageSize") ?? "20", 10) || 20));

    const where: Prisma.ProjectWhereInput = {};
    if (q) where.OR = [{ name: { contains: q } }, { developer: { contains: q } }];
    if (status) where.status = status;
    if (type) where.type = type;

    const [items, total] = await Promise.all([
      db.project.findMany({
        where,
        orderBy: { name: "asc" },
        skip: (page - 1) * pageSize,
        take: pageSize,
        include: PROJECT_INCLUDE,
      }),
      db.project.count({ where }),
    ]);
    return NextResponse.json({ items, total, page, pageSize });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to load projects" },
      { status: 500 }
    );
  }
}

/** POST /api/admin/projects — create a project. */
export async function POST(req: NextRequest) {
  const { user, error } = await requireAdminFresh();
  if (error) return error;

  try {
    const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
    if (!body) return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });

    const name = str(body.name);
    const developer = str(body.developer);
    const description = str(body.description);

    const missing = [
      !name && "name",
      !developer && "developer",
      !description && "description",
    ].filter(Boolean) as string[];
    if (missing.length > 0) {
      return NextResponse.json({ error: `Missing required fields: ${missing.join(", ")}` }, { status: 400 });
    }

    const type = str(body.type) ?? "CONDOMINIUM";
    if (!ALLOWED_TYPES.includes(type)) return NextResponse.json({ error: "Invalid project type" }, { status: 400 });
    const tenure = str(body.tenure) ?? "FREEHOLD";
    if (!ALLOWED_TENURE.includes(tenure)) return NextResponse.json({ error: "Invalid tenure" }, { status: 400 });
    const status = str(body.status) ?? "ACTIVE";
    if (!ALLOWED_STATUS.includes(status)) return NextResponse.json({ error: "Invalid status" }, { status: 400 });

    const areaId = str(body.areaId);
    if (areaId && !(await db.area.findUnique({ where: { id: areaId } }))) {
      return NextResponse.json({ error: "Area not found" }, { status: 400 });
    }

    const facilities = Array.isArray(body.facilities) ? body.facilities.map((s) => String(s).trim()).filter(Boolean) : [];
    const images = Array.isArray(body.images) ? body.images.map((s) => String(s).trim()).filter(Boolean) : [];
    const image = str(body.image) ?? images[0] ?? null;

    const slug = await uniqueProjectSlug(name!);
    const created = await db.project.create({
      data: {
        slug,
        name: name!,
        developer: developer!,
        type,
        tenure,
        address: str(body.address),
        areaId: areaId ?? null,
        completionYear: int(body.completionYear),
        totalUnits: int(body.totalUnits),
        blocks: int(body.blocks),
        floors: int(body.floors),
        maintenanceFee: num(body.maintenanceFee),
        description: description!,
        facilities: JSON.stringify(facilities),
        image,
        images: JSON.stringify(images),
        latitude: num(body.latitude),
        longitude: num(body.longitude),
        medianPsf: num(body.medianPsf),
        priceFrom: num(body.priceFrom),
        status,
        verified: Boolean(body.verified),
        source: "ADMIN",
      },
      include: PROJECT_INCLUDE,
    });

    await audit("create", `Project created by ${user.name}`, { id: created.id, name: created.name, slug: created.slug });
    return NextResponse.json({ item: created }, { status: 201 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to create project" },
      { status: 500 }
    );
  }
}
