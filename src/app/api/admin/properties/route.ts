import { NextRequest, NextResponse } from "next/server";
import type { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { requireAdminFresh } from "@/lib/session";

const ALLOWED_LISTING_TYPE = ["SALE", "RENT"];
const ALLOWED_PROPERTY_TYPES = [
  "CONDOMINIUM",
  "SERVICED_RESIDENCE",
  "APARTMENT",
  "TERRACE",
  "SEMI_DETACHED",
  "BUNGALOW",
  "TOWNHOUSE",
];
const ALLOWED_TENURE = ["FREEHOLD", "LEASEHOLD", "MALAY_RESERVED"];
const ALLOWED_STATUS = ["ACTIVE", "PENDING", "SOLD", "RENTED", "INACTIVE"];
const ALLOWED_VERIFICATION = ["VERIFIED", "AGENT_SUBMITTED", "UNVERIFIED"];

const PROPERTY_INCLUDE = {
  area: { select: { name: true, slug: true } },
  project: { select: { name: true, slug: true } },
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
async function uniquePropertySlug(base: string): Promise<string> {
  const root = slugify(base) || "listing";
  let candidate = root;
  let n = 1;
  for (;;) {
    const taken = await db.property.findUnique({ where: { slug: candidate }, select: { id: true } });
    if (!taken) return candidate;
    candidate = `${root}-${++n}`;
  }
}
async function audit(action: string, message: string, meta: Record<string, unknown>) {
  await db.systemLog.create({
    data: { level: "AUDIT", source: "admin", action, message, meta: JSON.stringify(meta) },
  });
}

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
    const page = Math.max(1, parseInt(sp.get("page") ?? "1", 10) || 1);
    const pageSize = Math.min(100, Math.max(1, parseInt(sp.get("pageSize") ?? "20", 10) || 20));

    const where: Prisma.PropertyWhereInput = {};
    if (q) where.OR = [{ title: { contains: q } }, { address: { contains: q } }];
    if (status) where.status = status;
    if (type) where.propertyType = type;
    if (listingType) where.listingType = listingType;

    const [items, total] = await Promise.all([
      db.property.findMany({
        where,
        orderBy: { postedAt: "desc" },
        skip: (page - 1) * pageSize,
        take: pageSize,
        include: PROPERTY_INCLUDE,
      }),
      db.property.count({ where }),
    ]);
    return NextResponse.json({ items, total, page, pageSize });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to load properties" },
      { status: 500 }
    );
  }
}

/** POST /api/admin/properties — create a listing. */
export async function POST(req: NextRequest) {
  const { user, error } = await requireAdminFresh();
  if (error) return error;

  try {
    const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
    if (!body) return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });

    const title = str(body.title);
    const description = str(body.description);
    const address = str(body.address);
    const price = num(body.price);
    const bedrooms = int(body.bedrooms);
    const bathrooms = int(body.bathrooms);
    const carParks = int(body.carParks);
    const builtUp = num(body.builtUp);

    const missing = [
      !title && "title",
      !description && "description",
      price === null && "price",
      bedrooms === null && "bedrooms",
      bathrooms === null && "bathrooms",
      carParks === null && "carParks",
      builtUp === null && "builtUp",
      !address && "address",
    ].filter(Boolean) as string[];
    if (missing.length > 0) {
      return NextResponse.json({ error: `Missing required fields: ${missing.join(", ")}` }, { status: 400 });
    }
    if (price! < 0 || builtUp! <= 0) {
      return NextResponse.json({ error: "Price must be non-negative and built-up size must be positive" }, { status: 400 });
    }
    if (bedrooms! < 0 || bathrooms! < 0 || carParks! < 0) {
      return NextResponse.json({ error: "Bedrooms, bathrooms and car parks cannot be negative" }, { status: 400 });
    }

    const listingType = str(body.listingType) ?? "SALE";
    if (!ALLOWED_LISTING_TYPE.includes(listingType)) {
      return NextResponse.json({ error: "Invalid listing type" }, { status: 400 });
    }
    const propertyType = str(body.propertyType) ?? "CONDOMINIUM";
    if (!ALLOWED_PROPERTY_TYPES.includes(propertyType)) {
      return NextResponse.json({ error: "Invalid property type" }, { status: 400 });
    }
    const tenure = str(body.tenure) ?? "FREEHOLD";
    if (!ALLOWED_TENURE.includes(tenure)) {
      return NextResponse.json({ error: "Invalid tenure" }, { status: 400 });
    }
    const status = str(body.status) ?? "ACTIVE";
    if (!ALLOWED_STATUS.includes(status)) {
      return NextResponse.json({ error: "Invalid status" }, { status: 400 });
    }
    const verification = str(body.verification) ?? "UNVERIFIED";
    if (!ALLOWED_VERIFICATION.includes(verification)) {
      return NextResponse.json({ error: "Invalid verification value" }, { status: 400 });
    }

    const areaId = str(body.areaId);
    if (areaId && !(await db.area.findUnique({ where: { id: areaId } }))) {
      return NextResponse.json({ error: "Area not found" }, { status: 400 });
    }
    const projectId = str(body.projectId);
    if (projectId && !(await db.project.findUnique({ where: { id: projectId } }))) {
      return NextResponse.json({ error: "Project not found" }, { status: 400 });
    }
    const agentId = str(body.agentId);
    if (agentId && !(await db.user.findUnique({ where: { id: agentId } }))) {
      return NextResponse.json({ error: "Agent not found" }, { status: 400 });
    }

    const images = Array.isArray(body.images) ? body.images.map((s) => String(s).trim()).filter(Boolean) : [];
    const facilities = Array.isArray(body.facilities) ? body.facilities.map((s) => String(s).trim()).filter(Boolean) : [];

    const slug = await uniquePropertySlug(title!);
    const created = await db.property.create({
      data: {
        slug,
        title: title!,
        description: description!,
        listingType,
        propertyType,
        price: price!,
        originalPrice: num(body.originalPrice),
        areaId: areaId ?? null,
        projectId: projectId ?? null,
        address: address!,
        postcode: str(body.postcode),
        city: str(body.city),
        state: str(body.state),
        latitude: num(body.latitude),
        longitude: num(body.longitude),
        bedrooms: bedrooms!,
        bathrooms: bathrooms!,
        carParks: carParks!,
        builtUp: builtUp!,
        landArea: num(body.landArea),
        floor: int(body.floor),
        totalFloors: int(body.totalFloors),
        tenure,
        furnish: str(body.furnish),
        condition: str(body.condition),
        occupancy: str(body.occupancy),
        facing: str(body.facing),
        maintenanceFee: num(body.maintenanceFee),
        facilities: JSON.stringify(facilities),
        images: JSON.stringify(images),
        agentId: agentId ?? null,
        status,
        verification,
        featured: Boolean(body.featured),
        source: "ADMIN",
      },
      include: PROPERTY_INCLUDE,
    });

    await audit("create", `Property created by ${user.name}`, { id: created.id, title: created.title, slug: created.slug });
    return NextResponse.json({ item: created }, { status: 201 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to create property" },
      { status: 500 }
    );
  }
}
