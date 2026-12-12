import { NextRequest, NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { db } from "@/lib/core/db";
import { requireActiveUser } from "@/lib/auth/server/session";

async function resolveUser(idOrEmail: { id: string; email: string }) {
  return (
    (idOrEmail.id ? await db.user.findUnique({ where: { id: idOrEmail.id }, select: { id: true } }) : null) ??
    (await db.user.findUnique({ where: { email: idOrEmail.email }, select: { id: true } }))
  );
}

/**
 * GET /api/saved-areas -> { items } (newest first)
 */
export async function GET() {
  const { user, error } = await requireActiveUser();
  if (error) return error;

  try {
    const owner = await resolveUser({ id: user.id, email: user.email });
    if (!owner) return NextResponse.json({ error: "Account not found." }, { status: 404 });

    const items = await db.savedArea.findMany({
      where: { userId: owner.id },
      orderBy: { createdAt: "desc" },
      select: {
        id: true,
        createdAt: true,
        areaId: true,
        area: {
          select: {
            slug: true,
            name: true,
            state: true,
            medianPrice: true,
            medianPsf: true,
            rentalYield: true,
          },
        },
      },
    });

    return NextResponse.json({ items });
  } catch (e) {
    console.error("[api/saved-areas] GET failed:", e);
    return NextResponse.json({ error: "Could not load saved areas." }, { status: 500 });
  }
}

/**
 * POST /api/saved-areas  body: { areaId }
 * 201 -> { id, areaId } | 409 -> { error: "Already saved" }
 */
export async function POST(req: NextRequest) {
  const { user, error } = await requireActiveUser();
  if (error) return error;

  try {
    const body = (await req.json().catch(() => null)) as { areaId?: unknown } | null;
    const areaId = typeof body?.areaId === "string" ? body.areaId.trim() : "";
    if (!areaId) return NextResponse.json({ error: "areaId is required." }, { status: 400 });

    const owner = await resolveUser({ id: user.id, email: user.email });
    if (!owner) return NextResponse.json({ error: "Account not found." }, { status: 404 });

    const area = await db.area.findUnique({ where: { id: areaId }, select: { id: true } });
    if (!area) return NextResponse.json({ error: "Area not found." }, { status: 404 });

    const existing = await db.savedArea.findUnique({
      where: { userId_areaId: { userId: owner.id, areaId } },
      select: { id: true },
    });
    if (existing) return NextResponse.json({ error: "Already saved" }, { status: 409 });

    const created = await db.savedArea.create({
      data: { userId: owner.id, areaId },
      select: { id: true, areaId: true },
    });

    return NextResponse.json(created, { status: 201 });
  } catch (e) {
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") {
      return NextResponse.json({ error: "Already saved" }, { status: 409 });
    }
    console.error("[api/saved-areas] POST failed:", e);
    return NextResponse.json({ error: "Could not save this area." }, { status: 500 });
  }
}

/**
 * DELETE /api/saved-areas?areaId=... -> 200 { ok: true }
 */
export async function DELETE(req: NextRequest) {
  const { user, error } = await requireActiveUser();
  if (error) return error;

  try {
    const areaId = req.nextUrl.searchParams.get("areaId");
    if (!areaId) return NextResponse.json({ error: "areaId query parameter is required." }, { status: 400 });

    const owner = await resolveUser({ id: user.id, email: user.email });
    if (!owner) return NextResponse.json({ error: "Account not found." }, { status: 404 });

    await db.savedArea.deleteMany({ where: { userId: owner.id, areaId } });

    return NextResponse.json({ ok: true });
  } catch (e) {
    console.error("[api/saved-areas] DELETE failed:", e);
    return NextResponse.json({ error: "Could not remove this area." }, { status: 500 });
  }
}
