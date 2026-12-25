/**
 * Personal / agent calendar entries stored in the Appointment table.
 * VIEWING rows belong to services/appointments.ts; every other Appointment.kind
 * is a calendar entry owned by User.id. No separate CalendarEntry table exists.
 */
import { db } from "@/lib/core/db";
import { auditLog } from "@/lib/core/audit";
import { ServiceError } from "./service-utils";
import { CALENDAR_ENTRY_KINDS, VIEWING_KIND, type CalendarEntryKind } from "@/lib/appointments/appointment-rules";

export class CalendarEntryError extends ServiceError {
  constructor(message: string, status = 400) { super(message, status, { component: "domain:appointments" }); }
}

export type CalendarActor = { id: string; role?: "USER" | "AGENT" | "ADMIN"; via?: "ai_chat" };

export type CalendarEntryInput = {
  kind: CalendarEntryKind;
  title: string;
  startsAt: string;
  endsAt?: string | null;
  location?: string | null;
  notes?: string | null;
};

export type CalendarEntryView = {
  id: string;
  kind: string;
  title: string;
  startsAt: string;
  endsAt: string | null;
  location: string | null;
  notes: string | null;
  note: string | null;
  preferredAt: Date;
  source: "ENTRY";
};

const text = (value: unknown) => (typeof value === "string" ? value.trim() : "");
const optionalText = (value: unknown, max: number) => text(value).slice(0, max) || null;
const via = (actor: CalendarActor) => (actor.via ? { via: actor.via } : {});

function actorId(actor: CalendarActor | null | undefined): string {
  const id = text(actor?.id);
  if (!id) throw new CalendarEntryError("Authentication required", 401);
  return id;
}

type ValidEntry = {
  kind: CalendarEntryKind;
  title: string;
  startsAt: Date;
  endsAt: Date | null;
  location: string | null;
  notes: string | null;
};

function validate(input: CalendarEntryInput | null | undefined): ValidEntry {
  if (!input || typeof input !== "object") throw new CalendarEntryError("Invalid calendar entry.");
  const kind = text(input.kind);
  if (!(CALENDAR_ENTRY_KINDS as readonly string[]).includes(kind)) throw new CalendarEntryError("Invalid calendar entry kind.");
  const title = text(input.title);
  if (title.length < 2 || title.length > 120) throw new CalendarEntryError("Title must be 2 to 120 characters.");
  const startsAt = new Date(input.startsAt);
  if (Number.isNaN(startsAt.getTime())) throw new CalendarEntryError("Invalid start time.");
  let endsAt: Date | null = null;
  if (input.endsAt) {
    endsAt = new Date(input.endsAt);
    if (Number.isNaN(endsAt.getTime()) || endsAt.getTime() <= startsAt.getTime()) {
      throw new CalendarEntryError("End time must be after the start time.");
    }
  }
  return {
    kind: kind as CalendarEntryKind,
    title,
    startsAt,
    endsAt,
    location: optionalText(input.location, 200),
    notes: optionalText(input.notes, 1000),
  };
}

function toView(row: {
  id: string;
  kind: string;
  name: string | null;
  preferredAt: Date;
  endsAt: Date | null;
  location: string | null;
  note: string | null;
}): CalendarEntryView {
  return {
    id: row.id,
    kind: row.kind,
    title: row.name ?? "",
    startsAt: row.preferredAt.toISOString(),
    endsAt: row.endsAt?.toISOString() ?? null,
    location: row.location,
    notes: row.note,
    note: row.note,
    preferredAt: row.preferredAt,
    source: "ENTRY",
  };
}

async function ownEntry(id: string, userId: string) {
  const row = await db.appointment.findFirst({
    where: { id, userId, kind: { not: VIEWING_KIND } },
    select: { id: true, kind: true },
  });
  if (!row) throw new CalendarEntryError("Calendar entry not found.", 404);
  return row;
}

export async function createCalendarEntry(input: CalendarEntryInput, actor: CalendarActor): Promise<{ id: string }> {
  const userId = actorId(actor);
  const value = validate(input);
  const entry = await db.appointment.create({
    data: {
      kind: value.kind,
      userId,
      name: value.title,
      preferredAt: value.startsAt,
      endsAt: value.endsAt,
      location: value.location,
      note: value.notes,
      status: "CONFIRMED",
    },
    select: { id: true },
  });
  await auditLog({
    source: "api",
    action: "calendar_entry_create",
    message: `Calendar entry ${entry.id} created`,
    meta: { entryId: entry.id, userId, kind: value.kind, ...via(actor) },
  });
  return { id: entry.id };
}

export async function updateCalendarEntry(id: string, input: CalendarEntryInput, actor: CalendarActor): Promise<{ ok: true }> {
  const userId = actorId(actor);
  await ownEntry(id, userId);
  const value = validate(input);
  await db.appointment.update({
    where: { id },
    data: {
      kind: value.kind,
      name: value.title,
      preferredAt: value.startsAt,
      endsAt: value.endsAt,
      location: value.location,
      note: value.notes,
    },
  });
  await auditLog({
    source: "api",
    action: "calendar_entry_update",
    message: `Calendar entry ${id} updated`,
    meta: { entryId: id, userId, kind: value.kind, ...via(actor) },
  });
  return { ok: true };
}

export async function deleteCalendarEntry(id: string, actor: CalendarActor): Promise<{ ok: true }> {
  const userId = actorId(actor);
  await ownEntry(id, userId);
  await db.appointment.delete({ where: { id } });
  await auditLog({
    source: "api",
    action: "calendar_entry_delete",
    message: `Calendar entry ${id} deleted`,
    meta: { entryId: id, userId, ...via(actor) },
  });
  return { ok: true };
}

export async function listCalendarEntries(
  actor: CalendarActor,
  range: { from?: string; to?: string } = {},
): Promise<CalendarEntryView[]> {
  const userId = actorId(actor);
  const from = range.from ? new Date(range.from) : null;
  const to = range.to ? new Date(range.to) : null;
  if ((from && Number.isNaN(from.getTime())) || (to && Number.isNaN(to.getTime()))) {
    throw new CalendarEntryError("Invalid calendar date range.");
  }
  const rows = await db.appointment.findMany({
    where: {
      userId,
      kind: { not: VIEWING_KIND },
      preferredAt: from || to ? { ...(from ? { gte: from } : {}), ...(to ? { lte: to } : {}) } : undefined,
    },
    orderBy: { preferredAt: "asc" },
    select: { id: true, kind: true, name: true, preferredAt: true, endsAt: true, location: true, note: true },
  });
  return rows.map(toView);
}
