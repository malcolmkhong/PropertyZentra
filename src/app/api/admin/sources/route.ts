import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/core/db";
import { requireAdminFresh } from "@/lib/auth/server/session";
import { createSource } from "@/lib/services/sources";
import { serviceErrorBody } from "@/lib/services/service-utils";

export const dynamic = "force-dynamic";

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

// POST /api/admin/sources — rules in createSource (src/lib/services/sources.ts)
export async function POST(req: NextRequest) {
  const { user, error } = await requireAdminFresh();
  if (error) return error;
  try {
    const body = (await req.json()) as Record<string, unknown>;
    const source = await createSource(body, { id: user.id, name: user.name });
    return NextResponse.json({ item: source }, { status: 201 });
  } catch (e) {
    const refused = serviceErrorBody(e);
    if (refused) return NextResponse.json(refused.body, { status: refused.status });
    console.error("POST /api/admin/sources", e);
    return NextResponse.json({ error: "Failed to create source" }, { status: 500 });
  }
}
