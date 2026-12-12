import { NextRequest, NextResponse } from "next/server";
import { requireAdminFresh } from "@/lib/auth/server/session";
import { serviceErrorBody } from "@/lib/services/service-utils";
import { getDailyBonus, setDailyBonus } from "@/lib/services/daily-bonus";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

/**
 * Extra daily AI messages for one member (rules in src/lib/services/daily-bonus.ts).
 * GET    → { bonus: { extra, until, note?, by?, at?, text } | null }
 * PUT    body { extra (1..1000), until? ("YYYY-MM-DD" Malaysia date, inclusive; null / omitted = no end), note? }
 *        → { user, bonus, before }   (extra 0 removes them)
 * DELETE → removes them → { user, bonus: null, before }
 */
async function handle(run: () => Promise<unknown>, what: string) {
  try {
    return NextResponse.json(await run());
  } catch (e) {
    const refused = serviceErrorBody(e);
    if (refused) return NextResponse.json(refused.body, { status: refused.status });
    console.error(`${what} /api/admin/users/[id]/daily-bonus failed:`, e);
    return NextResponse.json({ error: "Could not update the extra daily messages." }, { status: 500 });
  }
}

export async function GET(_req: NextRequest, ctx: Ctx) {
  const { error } = await requireAdminFresh();
  if (error) return error;
  const { id } = await ctx.params;
  return handle(async () => ({ bonus: await getDailyBonus(id) }), "GET");
}

export async function PUT(req: NextRequest, ctx: Ctx) {
  const { user: admin, error } = await requireAdminFresh();
  if (error) return error;
  const { id } = await ctx.params;
  const body = (await req.json().catch(() => null)) as { extra?: unknown; until?: unknown; note?: unknown } | null;
  if (!body || typeof body !== "object") return NextResponse.json({ error: "Invalid request body." }, { status: 400 });
  return handle(() => setDailyBonus(id, body, { id: admin.id, name: admin.name }), "PUT");
}

export async function DELETE(_req: NextRequest, ctx: Ctx) {
  const { user: admin, error } = await requireAdminFresh();
  if (error) return error;
  const { id } = await ctx.params;
  return handle(() => setDailyBonus(id, { extra: 0 }, { id: admin.id, name: admin.name }), "DELETE");
}
