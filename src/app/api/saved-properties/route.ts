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
 * GET /api/saved-properties -> { items } (newest first)
 */
export async function GET() {
  const { user, error } = await requireActiveUser();
  if (error) return error;

  try {
    const owner = await resolveUser({ id: user.id, email: user.email });
    if (!owner) return NextResponse.json({ error: "Account not found." }, { status: 404 });

    const items = await db.savedProperty.findMany({
      where: { userId: owner.id },
      orderBy: { createdAt: "desc" },
      select: {
        id: true,
        note: true,
        createdAt: true,
        propertyId: true,
        property: {
          select: {
            slug: true,
            title: true,
            price: true,
            listingType: true,
            images: true,
            builtUp: true,
            bedrooms: true,
            bathrooms: true,
            carParks: true,
            propertyType: true,
            area: { select: { name: true } },
          },
        },
      },
    });

    return NextResponse.json({ items });
  } catch (e) {
    console.error("[api/saved-properties] GET failed:", e);
    return NextResponse.json({ error: "Could not load saved properties." }, { status: 500 });
  }
}

/**
 * POST /api/saved-properties  body: { propertyId }
 * 201 -> { id, propertyId } | 409 -> { error: "Already saved" }
 */
export async function POST(req: NextRequest) {
  const { user, error } = await requireActiveUser();
  if (error) return error;

  try {
    const body = (await req.json().catch(() => null)) as { propertyId?: unknown } | null;
    const propertyId = typeof body?.propertyId === "string" ? body.propertyId.trim() : "";
    if (!propertyId) return NextResponse.json({ error: "propertyId is required." }, { status: 400 });

    const owner = await resolveUser({ id: user.id, email: user.email });
    if (!owner) return NextResponse.json({ error: "Account not found." }, { status: 404 });

    const property = await db.property.findUnique({ where: { id: propertyId }, select: { id: true } });
    if (!property) return NextResponse.json({ error: "Listing not found." }, { status: 404 });

    const existing = await db.savedProperty.findUnique({
      where: { userId_propertyId: { userId: owner.id, propertyId } },
      select: { id: true },
    });
    if (existing) return NextResponse.json({ error: "Already saved" }, { status: 409 });

    const created = await db.savedProperty.create({
      data: { userId: owner.id, propertyId },
      select: { id: true, propertyId: true },
    });

    return NextResponse.json(created, { status: 201 });
  } catch (e) {
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") {
      return NextResponse.json({ error: "Already saved" }, { status: 409 });
    }
    console.error("[api/saved-properties] POST failed:", e);
    return NextResponse.json({ error: "Could not save this property." }, { status: 500 });
  }
}

/**
 * DELETE /api/saved-properties?propertyId=... -> 200 { ok: true }
 */
export async function DELETE(req: NextRequest) {
  const { user, error } = await requireActiveUser();
  if (error) return error;

  try {
    const propertyId = req.nextUrl.searchParams.get("propertyId");
    if (!propertyId) return NextResponse.json({ error: "propertyId query parameter is required." }, { status: 400 });

    const owner = await resolveUser({ id: user.id, email: user.email });
    if (!owner) return NextResponse.json({ error: "Account not found." }, { status: 404 });

    await db.savedProperty.deleteMany({ where: { userId: owner.id, propertyId } });

    return NextResponse.json({ ok: true });
  } catch (e) {
    console.error("[api/saved-properties] DELETE failed:", e);
    return NextResponse.json({ error: "Could not remove this property." }, { status: 500 });
  }
}
