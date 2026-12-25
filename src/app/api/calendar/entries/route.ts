import { serviceErrorBody } from "@/lib/core/validation";
import { NextRequest, NextResponse } from "next/server";
import { requireActiveUser } from "@/lib/auth/server/session";
import { CalendarEntryError, createCalendarEntry, type CalendarEntryInput } from "@/lib/services/calendar-entries";

export const dynamic = "force-dynamic";

/** POST /api/calendar/entries — create a personal/agent calendar entry for the signed-in user. */
export async function POST(req: NextRequest) {
  const { user, error } = await requireActiveUser();
  if (error) return error;

  try {
    const body = (await req.json().catch(() => null)) as CalendarEntryInput | null;
    if (!body || typeof body !== "object") {
      return NextResponse.json({ error: "Invalid calendar entry." }, { status: 400 });
    }
    const entry = await createCalendarEntry(body, { id: user.id });
    return NextResponse.json({ ok: true, id: entry.id }, { status: 201 });
  } catch (err) {
    const refused = serviceErrorBody(err);
    if (refused) return NextResponse.json(refused.body, { status: refused.status });
    console.error("POST /api/calendar/entries failed:", err);
    return NextResponse.json({ error: "Failed to create the calendar entry." }, { status: 500 });
  }
}
