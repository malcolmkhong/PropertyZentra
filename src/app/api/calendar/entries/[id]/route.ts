import { serviceErrorBody } from "@/lib/core/validation";
import { NextRequest, NextResponse } from "next/server";
import { requireActiveUser } from "@/lib/auth/server/session";
import {
  CalendarEntryError,
  deleteCalendarEntry,
  updateCalendarEntry,
  type CalendarEntryInput,
} from "@/lib/services/calendar-entries";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

/** PATCH /api/calendar/entries/[id] — edit the signed-in user's own entry. */
export async function PATCH(req: NextRequest, ctx: Ctx) {
  const { user, error } = await requireActiveUser();
  if (error) return error;
  const { id } = await ctx.params;

  try {
    const body = (await req.json().catch(() => null)) as CalendarEntryInput | null;
    if (!body || typeof body !== "object") {
      return NextResponse.json({ error: "Invalid calendar entry." }, { status: 400 });
    }
    await updateCalendarEntry(id, body, { id: user.id });
    return NextResponse.json({ ok: true });
  } catch (err) {
    const refused = serviceErrorBody(err);
    if (refused) return NextResponse.json(refused.body, { status: refused.status });
    console.error("PATCH /api/calendar/entries/[id] failed:", err);
    return NextResponse.json({ error: "Failed to update the calendar entry." }, { status: 500 });
  }
}

/** DELETE /api/calendar/entries/[id] — remove the signed-in user's own entry. */
export async function DELETE(_req: NextRequest, ctx: Ctx) {
  const { user, error } = await requireActiveUser();
  if (error) return error;
  const { id } = await ctx.params;

  try {
    await deleteCalendarEntry(id, { id: user.id });
    return NextResponse.json({ ok: true });
  } catch (err) {
    const refused = serviceErrorBody(err);
    if (refused) return NextResponse.json(refused.body, { status: refused.status });
    console.error("DELETE /api/calendar/entries/[id] failed:", err);
    return NextResponse.json({ error: "Failed to delete the calendar entry." }, { status: 500 });
  }
}
