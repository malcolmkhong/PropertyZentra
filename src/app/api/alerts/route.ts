import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireActiveUser } from "@/lib/session";

const bad = (error: string) => NextResponse.json({ error }, { status: 400 });

async function resolveUser(idOrEmail: { id: string; email: string }) {
  return (
    (idOrEmail.id ? await db.user.findUnique({ where: { id: idOrEmail.id }, select: { id: true } }) : null) ??
    (await db.user.findUnique({ where: { email: idOrEmail.email }, select: { id: true } }))
  );
}

/**
 * GET /api/alerts -> { items } with property { slug,title,price } / area { name,slug } includes.
 */
export async function GET() {
  const { user, error } = await requireActiveUser();
  if (error) return error;

  try {
    const owner = await resolveUser({ id: user.id, email: user.email });
    if (!owner) return NextResponse.json({ error: "Account not found." }, { status: 404 });

    const items = await db.priceAlert.findMany({
      where: { userId: owner.id },
      orderBy: { createdAt: "desc" },
      include: {
        property: { select: { slug: true, title: true, price: true } },
        area: { select: { name: true, slug: true } },
      },
    });

    return NextResponse.json({ items });
  } catch (e) {
    console.error("[api/alerts] GET failed:", e);
    return NextResponse.json({ error: "Could not load price alerts." }, { status: 500 });
  }
}

/**
 * POST /api/alerts
 * body: { propertyId | propertySlug | areaId } (exactly one), targetPrice > 0, condition: BELOW | ABOVE
 * 201 -> created alert (with target includes)
 */
export async function POST(req: NextRequest) {
  const { user, error } = await requireActiveUser();
  if (error) return error;

  try {
    const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
    if (!body || typeof body !== "object") return bad("Invalid request body.");

    const propertyId = typeof body.propertyId === "string" ? body.propertyId.trim() : "";
    const propertySlug = typeof body.propertySlug === "string" ? body.propertySlug.trim() : "";
    const areaId = typeof body.areaId === "string" ? body.areaId.trim() : "";

    const targets = [propertyId, propertySlug, areaId].filter(Boolean);
    if (targets.length === 0) return bad("Choose a listing or an area to watch.");
    if (targets.length > 1) return bad("Watch either a listing or an area — not both.");

    const targetPrice = Number(body.targetPrice);
    if (!Number.isFinite(targetPrice) || targetPrice <= 0 || targetPrice > 100_000_000) {
      return bad("Enter a valid target price above RM 0.");
    }
    const condition = typeof body.condition === "string" ? body.condition : "BELOW";
    if (condition !== "BELOW" && condition !== "ABOVE") {
      return bad("Condition must be BELOW or ABOVE.");
    }

    const owner = await resolveUser({ id: user.id, email: user.email });
    if (!owner) return NextResponse.json({ error: "Account not found." }, { status: 404 });

    let resolvedPropertyId: string | null = null;
    let resolvedAreaId: string | null = null;

    if (propertyId || propertySlug) {
      const property = await db.property.findUnique({
        where: propertyId ? { id: propertyId } : { slug: propertySlug },
        select: { id: true },
      });
      if (!property) {
        return NextResponse.json(
          { error: "No listing found with that slug. Check the URL of the listing page and try again." },
          { status: 404 }
        );
      }
      resolvedPropertyId = property.id;
    } else {
      const area = await db.area.findUnique({ where: { id: areaId }, select: { id: true } });
      if (!area) return NextResponse.json({ error: "Area not found." }, { status: 404 });
      resolvedAreaId = area.id;
    }

    const created = await db.priceAlert.create({
      data: {
        userId: owner.id,
        propertyId: resolvedPropertyId,
        areaId: resolvedAreaId,
        targetPrice,
        condition,
        active: true,
      },
      include: {
        property: { select: { slug: true, title: true, price: true } },
        area: { select: { name: true, slug: true } },
      },
    });

    return NextResponse.json(created, { status: 201 });
  } catch (e) {
    console.error("[api/alerts] POST failed:", e);
    return NextResponse.json({ error: "Could not create the alert." }, { status: 500 });
  }
}

/**
 * PATCH /api/alerts  body: { id, active?, targetPrice? } — ownership enforced.
 */
export async function PATCH(req: NextRequest) {
  const { user, error } = await requireActiveUser();
  if (error) return error;

  try {
    const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
    if (!body || typeof body !== "object") return bad("Invalid request body.");

    const id = typeof body.id === "string" ? body.id.trim() : "";
    if (!id) return bad("id is required.");
    if (body.active === undefined && body.targetPrice === undefined) {
      return bad("Nothing to update — pass active and/or targetPrice.");
    }
    if (body.active !== undefined && typeof body.active !== "boolean") {
      return bad("active must be true or false.");
    }
    let targetPrice: number | undefined;
    if (body.targetPrice !== undefined) {
      targetPrice = Number(body.targetPrice);
      if (!Number.isFinite(targetPrice) || targetPrice <= 0 || targetPrice > 100_000_000) {
        return bad("Enter a valid target price above RM 0.");
      }
    }

    const owner = await resolveUser({ id: user.id, email: user.email });
    if (!owner) return NextResponse.json({ error: "Account not found." }, { status: 404 });

    const existing = await db.priceAlert.findFirst({ where: { id, userId: owner.id }, select: { id: true } });
    if (!existing) return NextResponse.json({ error: "Alert not found." }, { status: 404 });

    const updated = await db.priceAlert.update({
      where: { id },
      data: {
        ...(body.active !== undefined ? { active: body.active as boolean } : {}),
        ...(targetPrice !== undefined ? { targetPrice } : {}),
      },
      include: {
        property: { select: { slug: true, title: true, price: true } },
        area: { select: { name: true, slug: true } },
      },
    });

    return NextResponse.json(updated);
  } catch (e) {
    console.error("[api/alerts] PATCH failed:", e);
    return NextResponse.json({ error: "Could not update the alert." }, { status: 500 });
  }
}

/**
 * DELETE /api/alerts?id=... -> 200 { ok: true } (ownership enforced)
 */
export async function DELETE(req: NextRequest) {
  const { user, error } = await requireActiveUser();
  if (error) return error;

  try {
    const id = req.nextUrl.searchParams.get("id");
    if (!id) return bad("id query parameter is required.");

    const owner = await resolveUser({ id: user.id, email: user.email });
    if (!owner) return NextResponse.json({ error: "Account not found." }, { status: 404 });

    const existing = await db.priceAlert.findFirst({ where: { id, userId: owner.id }, select: { id: true } });
    if (!existing) return NextResponse.json({ error: "Alert not found." }, { status: 404 });

    await db.priceAlert.delete({ where: { id } });

    return NextResponse.json({ ok: true });
  } catch (e) {
    console.error("[api/alerts] DELETE failed:", e);
    return NextResponse.json({ error: "Could not delete the alert." }, { status: 500 });
  }
}
