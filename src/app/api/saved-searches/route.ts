import { serviceErrorBody } from "@/lib/core/validation";
import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/core/db";
import { requireActiveUser } from "@/lib/auth/server/session";
import { AlertError, setSavedSearchAlerts } from "@/lib/services/alerts";
import { SavedSearchError, createSavedSearch } from "@/lib/services/saved-searches";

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
 * POST /api/saved-searches  body: { name?, query, alertsEnabled? }  (rules in src/lib/services/saved-searches.ts)
 * query: the /properties filter params — a JSON string or an object; stored in the shared stored form.
 * name: optional (a suggested name is used when missing); alertsEnabled defaults to true.
 * 201 -> created item · 400 { error } · 409 { error, code: "DUPLICATE_SEARCH", existing: { id, name } } | { error, code: "SEARCH_LIMIT" }
 */
export async function POST(req: NextRequest) {
  const { user, error } = await requireActiveUser();
  if (error) return error;

  try {
    const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
    if (!body || typeof body !== "object") return bad("Invalid request body.");

    const owner = await resolveUser({ id: user.id, email: user.email });
    if (!owner) return NextResponse.json({ error: "Account not found." }, { status: 404 });

    return NextResponse.json(await createSavedSearch(owner.id, body), { status: 201 });
  } catch (e) {
    if (e instanceof SavedSearchError) {
      const refused = serviceErrorBody(e);
      if (refused) return NextResponse.json({ ...refused.body, ...(e.existing ? { existing: e.existing } : {}) }, { status: refused.status });
    }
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

    const owner = await resolveUser({ id: user.id, email: user.email });
    if (!owner) return NextResponse.json({ error: "Account not found." }, { status: 404 });
    // rules in src/lib/services/alerts.ts
    return NextResponse.json(await setSavedSearchAlerts(owner.id, body));
  } catch (e) {
    const refused = serviceErrorBody(e);
    if (refused) return NextResponse.json(refused.body, { status: refused.status });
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
