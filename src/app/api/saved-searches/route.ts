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
 * GET /api/saved-searches -> { items } (newest first)
 */
export async function GET() {
  const { user, error } = await requireActiveUser();
  if (error) return error;

  try {
    const owner = await resolveUser({ id: user.id, email: user.email });
    if (!owner) return NextResponse.json({ error: "Account not found." }, { status: 404 });

    const items = await db.savedSearch.findMany({
      where: { userId: owner.id },
      orderBy: { createdAt: "desc" },
    });

    return NextResponse.json({ items });
  } catch (e) {
    console.error("[api/saved-searches] GET failed:", e);
    return NextResponse.json({ error: "Could not load saved searches." }, { status: 500 });
  }
}

/**
 * POST /api/saved-searches  body: { name, query, alertsEnabled? }
 * query: JSON string of the search params object. 201 -> created item
 */
export async function POST(req: NextRequest) {
  const { user, error } = await requireActiveUser();
  if (error) return error;

  try {
    const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
    if (!body || typeof body !== "object") return bad("Invalid request body.");

    const name = typeof body.name === "string" ? body.name.trim() : "";
    if (name.length < 2 || name.length > 80) return bad("Give the search a name (2-80 characters).");

    if (typeof body.query !== "string" || !body.query.trim()) {
      return bad("A search query is required.");
    }
    let parsed: unknown;
    try {
      parsed = JSON.parse(body.query);
    } catch {
      return bad("The search query must be valid JSON.");
    }
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return bad("The search query must be a JSON object of search params.");
    }
    if (JSON.stringify(parsed).length > 2000) {
      return bad("The search query is too large.");
    }
    const alertsEnabled = body.alertsEnabled === undefined ? false : body.alertsEnabled === true;
    if (body.alertsEnabled !== undefined && typeof body.alertsEnabled !== "boolean") {
      return bad("alertsEnabled must be true or false.");
    }

    const owner = await resolveUser({ id: user.id, email: user.email });
    if (!owner) return NextResponse.json({ error: "Account not found." }, { status: 404 });

    const created = await db.savedSearch.create({
      data: {
        userId: owner.id,
        name,
        query: JSON.stringify(parsed),
        alertsEnabled,
      },
    });

    return NextResponse.json(created, { status: 201 });
  } catch (e) {
    console.error("[api/saved-searches] POST failed:", e);
    return NextResponse.json({ error: "Could not save this search." }, { status: 500 });
  }
}

/**
 * PATCH /api/saved-searches  body: { id, alertsEnabled }
 * Ownership enforced — 404 when the row is missing or not owned by the caller.
 */
export async function PATCH(req: NextRequest) {
  const { user, error } = await requireActiveUser();
  if (error) return error;

  try {
    const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
    if (!body || typeof body !== "object") return bad("Invalid request body.");

    const id = typeof body.id === "string" ? body.id.trim() : "";
    if (!id) return bad("id is required.");
    if (typeof body.alertsEnabled !== "boolean") return bad("alertsEnabled must be true or false.");

    const owner = await resolveUser({ id: user.id, email: user.email });
    if (!owner) return NextResponse.json({ error: "Account not found." }, { status: 404 });

    const existing = await db.savedSearch.findFirst({ where: { id, userId: owner.id }, select: { id: true } });
    if (!existing) return NextResponse.json({ error: "Saved search not found." }, { status: 404 });

    const updated = await db.savedSearch.update({
      where: { id },
      data: { alertsEnabled: body.alertsEnabled },
    });

    return NextResponse.json(updated);
  } catch (e) {
    console.error("[api/saved-searches] PATCH failed:", e);
    return NextResponse.json({ error: "Could not update this search." }, { status: 500 });
  }
}

/**
 * DELETE /api/saved-searches?id=... -> 200 { ok: true } (ownership enforced)
 */
export async function DELETE(req: NextRequest) {
  const { user, error } = await requireActiveUser();
  if (error) return error;

  try {
    const id = req.nextUrl.searchParams.get("id");
    if (!id) return bad("id query parameter is required.");

    const owner = await resolveUser({ id: user.id, email: user.email });
    if (!owner) return NextResponse.json({ error: "Account not found." }, { status: 404 });

    const existing = await db.savedSearch.findFirst({ where: { id, userId: owner.id }, select: { id: true } });
    if (!existing) return NextResponse.json({ error: "Saved search not found." }, { status: 404 });

    await db.savedSearch.delete({ where: { id } });

    return NextResponse.json({ ok: true });
  } catch (e) {
    console.error("[api/saved-searches] DELETE failed:", e);
    return NextResponse.json({ error: "Could not delete this search." }, { status: 500 });
  }
}
