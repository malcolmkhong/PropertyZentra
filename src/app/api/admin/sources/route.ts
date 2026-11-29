import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireAdminFresh } from "@/lib/session";

export const dynamic = "force-dynamic";

const TYPES = ["GOVERNMENT", "PORTAL", "BANK", "NEWS"];
const METHODS = ["RSS", "API", "CRAWL", "MANUAL"];
const ACCESS_LEVELS = ["PUBLIC", "LICENSED", "RESTRICTED"];
const STATUSES = ["ACTIVE", "INACTIVE", "BLOCKED"];

// GET /api/admin/sources — all research sources
export async function GET(req: NextRequest) {
  const { error } = await requireAdminFresh();
  if (error) return error;
  try {
    const sp = req.nextUrl.searchParams;
    const pageSize = Math.min(100, Math.max(1, Number(sp.get("pageSize")) || 100));
    const items = await db.researchSource.findMany({ orderBy: { name: "asc" }, take: pageSize });
    return NextResponse.json({ items, total: items.length, page: 1, pageSize });
  } catch (e) {
    console.error("GET /api/admin/sources", e);
    return NextResponse.json({ error: "Failed to load sources" }, { status: 500 });
  }
}

// POST /api/admin/sources
export async function POST(req: NextRequest) {
  const { user, error } = await requireAdminFresh();
  if (error) return error;
  try {
    const body = (await req.json()) as Record<string, unknown>;
    const name = String(body.name ?? "").trim();
    const url = String(body.url ?? "").trim();

    if (!name) return NextResponse.json({ error: "Name is required" }, { status: 400 });
    if (!url.startsWith("https://")) {
      return NextResponse.json({ error: "URL must be a secure https URL" }, { status: 400 });
    }

    const existing = await db.researchSource.findUnique({ where: { name } });
    if (existing) return NextResponse.json({ error: "A source with this name already exists" }, { status: 400 });

    const reliabilityRaw = Number(body.reliability);
    const reliability = Number.isNaN(reliabilityRaw) ? 95 : Math.min(100, Math.max(0, reliabilityRaw));

    const source = await db.researchSource.create({
      data: {
        name,
        url,
        type: TYPES.includes(String(body.type)) ? String(body.type) : "NEWS",
        method: METHODS.includes(String(body.method)) ? String(body.method) : "RSS",
        accessLevel: ACCESS_LEVELS.includes(String(body.accessLevel)) ? String(body.accessLevel) : "PUBLIC",
        status: STATUSES.includes(String(body.status)) ? String(body.status) : "ACTIVE",
        notes: body.notes ? String(body.notes).trim() || null : null,
        reliability,
      },
    });

    await db.systemLog.create({
      data: {
        level: "AUDIT", source: "admin", action: "source_create",
        message: `Research source created: ${source.name} (${source.type}/${source.method}, ${source.accessLevel})`,
        meta: JSON.stringify({ name: source.name, by: user.name }),
      },
    });

    return NextResponse.json({ item: source }, { status: 201 });
  } catch (e) {
    console.error("POST /api/admin/sources", e);
    return NextResponse.json({ error: "Failed to create source" }, { status: 500 });
  }
}
