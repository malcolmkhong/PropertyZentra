import { serviceErrorBody } from "@/lib/core/validation";
import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/core/db";
import { requireActiveUser } from "@/lib/auth/server/session";
import { AlertError, createPriceAlert, listPriceAlerts, updatePriceAlert } from "@/lib/services/alerts";

const bad = (error: string) => NextResponse.json({ error }, { status: 400 });

async function resolveUser(idOrEmail: { id: string; email: string }) {
  return (
    (idOrEmail.id ? await db.user.findUnique({ where: { id: idOrEmail.id }, select: { id: true } }) : null) ??
    (await db.user.findUnique({ where: { email: idOrEmail.email }, select: { id: true } }))
  );
}

const alertError = (e: AlertError) => { const refused = serviceErrorBody(e); return NextResponse.json(refused?.body ?? { error: e.message }, { status: refused?.status ?? e.status }); };

/**
 * GET /api/alerts -> { items } with property { slug,title,price } / area { name,slug } includes.
 */
export async function GET() {
  const { user, error } = await requireActiveUser();
  if (error) return error;

  try {
    const owner = await resolveUser({ id: user.id, email: user.email });
    if (!owner) return NextResponse.json({ error: "Account not found." }, { status: 404 });
    return NextResponse.json({ items: await listPriceAlerts(owner.id) });
  } catch (e) {
    console.error("[api/alerts] GET failed:", e);
    return NextResponse.json({ error: "Could not load price alerts." }, { status: 500 });
  }
}

/**
 * POST /api/alerts
 * body: { propertyId | propertySlug | areaId } (exactly one), targetPrice > 0, condition: BELOW | ABOVE
 * 201 -> created alert (with target includes); rules in src/lib/services/alerts.ts
 */
export async function POST(req: NextRequest) {
  const { user, error } = await requireActiveUser();
  if (error) return error;

  try {
    const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
    if (!body || typeof body !== "object") return bad("Invalid request body.");
    const owner = await resolveUser({ id: user.id, email: user.email });
    if (!owner) return NextResponse.json({ error: "Account not found." }, { status: 404 });
    return NextResponse.json(await createPriceAlert(owner.id, body), { status: 201 });
  } catch (e) {
    if (e instanceof AlertError) return alertError(e);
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
    const owner = await resolveUser({ id: user.id, email: user.email });
    if (!owner) return NextResponse.json({ error: "Account not found." }, { status: 404 });
    return NextResponse.json(await updatePriceAlert(owner.id, body));
  } catch (e) {
    if (e instanceof AlertError) return alertError(e);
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
