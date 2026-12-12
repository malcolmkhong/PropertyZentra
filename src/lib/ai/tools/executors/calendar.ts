/**
 * Calendar / free-form viewing tools (BUSINESS-PLAN §12).
 *
 * Reads use the same availability service the booking screens use. Writes never bypass the gate:
 * they validate arguments, scope the record to the caller, and (on ctx.dryRun) return the current
 * values for the confirmation card before calling the same services as the portal. No provider or
 * gateway routing lives here.
 */
import { db } from "@/lib/core/db";
import { APP_TIME_ZONE, labelize } from "@/lib/core/format";
import { CALENDAR_ENTRY_KINDS, type CalendarEntryKind } from "@/lib/appointments/appointment-rules";
import { validateEntryInput } from "@/features/calendar/lib/calendar-utils";
import {
  APPOINTMENT_STATUSES,
  APPOINTMENT_STATUS_FLOW,
  REQUESTER_CANCELLABLE_STATUSES,
  RESPONSE_NOTE_MAX,
  cancelOwnViewing,
  getAgentAvailability,
  listAvailableSlots,
  markAppointmentNoShow,
  proposeAppointmentTime,
  respondToProposal,
  respondToViewing,
  updateAgentAvailability,
  type AppointmentActor,
  type AvailabilityConfig,
} from "@/lib/services/appointments";
import {
  createCalendarEntry,
  deleteCalendarEntry,
  updateCalendarEntry,
  type CalendarActor,
  type CalendarEntryInput as ServiceCalendarEntryInput,
} from "@/lib/services/calendar-entries";
import { parseChoice } from "@/lib/services/service-utils";
import {
  argNumber,
  argText,
  assertActiveAgent,
  assertStatusMove,
  codeLabel,
  has,
  malaysiaDateTimeArg,
  preflightPassed,
  rejectUnknownArgs,
  resolveListing,
  whenText,
} from "./shared";
import type { ExecutorMap, ToolArgs, ToolContext } from "./types";

const CALENDAR_LINK = {
  ADMIN: "/admin/calendar",
  AGENT: "/agent/calendar",
  USER: "/account/calendar",
} as const;

const VIEWING_LINK = {
  ADMIN: "/admin/enquiries",
  AGENT: "/agent/appointments",
  USER: "/account/appointments",
} as const;

const STATUS_WORDS: Record<string, string> = {
  PROPOSE: "PROPOSED",
  PROPOSED: "PROPOSED",
  NOSHOW: "NO_SHOW",
  "NO_SHOW": "NO_SHOW",
  NO_SHOWN: "NO_SHOW",
  CONFIRM: "SCHEDULED",
  CONFIRMED: "SCHEDULED",
  APPROVE: "SCHEDULED",
  APPROVED: "SCHEDULED",
  DECLINE: "DECLINED",
  REJECT: "DECLINED",
  REJECTED: "DECLINED",
  CANCEL: "CANCELLED",
  CANCELED: "CANCELLED",
  COMPLETE: "COMPLETED",
  DONE: "COMPLETED",
};

const MEMBER_ENTRY_KINDS = ["PERSONAL", "MILESTONE"] as const;
const RESPONSE_STATUSES = ["SCHEDULED", "DECLINED", "CANCELLED"] as const;

const slotClock = new Intl.DateTimeFormat("en-MY", {
  timeZone: APP_TIME_ZONE,
  hour: "numeric",
  minute: "2-digit",
});

function actor(ctx: ToolContext): AppointmentActor {
  return { id: ctx.userId, role: ctx.role, via: "ai_chat" };
}

function calendarActor(ctx: ToolContext): CalendarActor {
  return { id: ctx.userId, role: ctx.role, via: "ai_chat" };
}

function staffActor(ctx: ToolContext): AppointmentActor & { role: "AGENT" | "ADMIN" } {
  if (ctx.role === "USER") throw new Error("Only an agent or admin can perform this viewing action.");
  return { id: ctx.userId, role: ctx.role, via: "ai_chat" };
}

function clip(value: string, max: number): string {
  return value.length <= max ? value : `${value.slice(0, max - 1)}…`;
}

function reasonText(args: ToolArgs, key: string, required: boolean): string | undefined {
  const raw = args[key] ?? (key === "responseNote" ? args.reason : undefined);
  const value = typeof raw === "string" ? raw.trim() : undefined;
  if (required && !value) throw new Error(`${key === "reason" ? "reason" : "responseNote"} is required (max ${RESPONSE_NOTE_MAX} chars).`);
  if (value && value.length > RESPONSE_NOTE_MAX) throw new Error(`The note can be at most ${RESPONSE_NOTE_MAX} characters.`);
  return value;
}

function futureIso(args: ToolArgs, key: string, required = true): string | undefined {
  const raw = malaysiaDateTimeArg(args, key);
  if (!raw) {
    if (required) throw new Error(`${key} is required.`);
    return undefined;
  }
  const at = new Date(raw);
  if (Number.isNaN(at.getTime())) throw new Error(`${key} must be a valid date and time.`);
  if (at.getTime() <= Date.now()) throw new Error(`${key} must be in the future.`);
  return at.toISOString();
}

function slotLabel(value: Date): string {
  return slotClock.format(value);
}

function isMalaysiaDate(value: unknown): value is string {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const at = new Date(`${value}T00:00:00+08:00`);
  return !Number.isNaN(at.getTime());
}

async function listingForSlots(ref: string, ctx: ToolContext) {
  const found = await resolveListing(ref);
  if (!found) throw new Error("Listing not found. Look it up first with property_search.");
  const property = await db.property.findUnique({
    where: { id: found.id },
    select: { id: true, title: true, slug: true, status: true, agentId: true },
  });
  if (!property) throw new Error("Listing not found. Look it up first with property_search.");
  if (ctx.role === "USER" && property.status !== "ACTIVE") throw new Error("Viewings can only be requested on an ACTIVE listing.");
  return property;
}

async function viewingRow(id: string, ctx: ToolContext) {
  const row = await db.appointment.findUnique({
    where: { id },
    select: {
      id: true,
      name: true,
      status: true,
      preferredAt: true,
      proposedAt: true,
      agentId: true,
      userId: true,
      reason: true,
      proposedBy: true,
      property: { select: { title: true, slug: true, agentId: true } },
    },
  });
  const visible = row && (
    ctx.role === "ADMIN"
    || (ctx.role === "AGENT" && row.property?.agentId === ctx.userId)
    || (ctx.role === "USER" && row.userId === ctx.userId)
  );
  // Same answer for "missing" and "not yours", like the portal screens.
  if (!visible || !row) throw new Error(`Viewing "${id}" not found among the requests you can see.`);
  return row;
}

async function entryRow(id: string, ctx: ToolContext) {
  const row = await db.appointment.findFirst({
    where: { id, userId: ctx.userId, kind: { not: "VIEWING" } },
    select: { id: true, kind: true, name: true, preferredAt: true, endsAt: true, location: true, note: true, status: true },
  });
  if (!row) throw new Error(`Calendar entry "${id}" not found among your entries.`);
  return row;
}

function entryInputFrom(row: Awaited<ReturnType<typeof entryRow>>) {
  return {
    kind: row.kind,
    title: row.name ?? "Calendar entry",
    startsAt: row.preferredAt.toISOString(),
    endsAt: row.endsAt?.toISOString() ?? null,
    location: row.location,
    notes: row.note,
  };
}

function availabilityPatch(args: ToolArgs, current: AvailabilityConfig) {
  const time = (value: unknown, field: string): string => {
    const raw = typeof value === "string" ? value.trim() : "";
    if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(raw)) throw new Error(`${field} must be HH:mm in Malaysia time.`);
    return raw;
  };
  const whole = (value: unknown, field: string, min: number, max: number): number => {
    const raw = argNumber({ value }, "value");
    if (raw === undefined || !Number.isInteger(raw) || raw < min || raw > max) throw new Error(`${field} must be a whole number between ${min} and ${max}.`);
    return raw;
  };
  const patch: Partial<AvailabilityConfig> = {};
  const hours = args.workingHours;
  if (hours && typeof hours === "object" && !Array.isArray(hours)) {
    const h = hours as Record<string, unknown>;
    patch.workingHours = {
      start: time(h.start, "workingHours.start"),
      end: time(h.end, "workingHours.end"),
    };
  }
  const start = argText(args, "workingHoursStart");
  const end = argText(args, "workingHoursEnd");
  if (start || end) {
    patch.workingHours = {
      start: time(start ?? current.workingHours.start, "workingHoursStart"),
      end: time(end ?? current.workingHours.end, "workingHoursEnd"),
    };
  }
  if (patch.workingHours && patch.workingHours.start >= patch.workingHours.end) throw new Error("Working hours must end after they start.");
  if (has(args, "slotMinutes")) patch.slotMinutes = whole(args.slotMinutes, "slotMinutes", 15, 480);
  if (has(args, "gapMinutes")) patch.gapMinutes = whole(args.gapMinutes, "gapMinutes", 0, 240);
  if (has(args, "maxPerDay")) patch.maxPerDay = whole(args.maxPerDay, "maxPerDay", 1, 40);
  if (has(args, "minNoticeMinutes")) patch.minNoticeMinutes = whole(args.minNoticeMinutes, "minNoticeMinutes", 0, 10080);
  if (has(args, "maxDaysAhead")) patch.maxDaysAhead = whole(args.maxDaysAhead, "maxDaysAhead", 1, 365);
  if (has(args, "daysOff")) {
    const raw = Array.isArray(args.daysOff) ? args.daysOff : typeof args.daysOff === "string" ? args.daysOff.split(",") : null;
    if (!raw) throw new Error("daysOff must be a list of weekday numbers (0=Sunday).");
    const days = raw.map((day) => whole(day, "daysOff", 0, 6));
    patch.daysOff = [...new Set(days)].sort((a, b) => a - b);
  }
  return patch;
}

export const calendarExecutors: ExecutorMap = {
  // L7 — real availability, never an invented time.
  async viewing_slots(args, ctx) {
    rejectUnknownArgs(args, ["propertyId", "propertySlug", "listing", "date", "agentId", "mode", "appointmentId"]);
    const ref = argText(args, "propertyId") ?? argText(args, "propertySlug") ?? argText(args, "listing");
    if (!ref) throw new Error("propertyId (or propertySlug/listing) is required. Find the listing first.");
    const date = args.date;
    if (!isMalaysiaDate(date)) throw new Error("date must be one Malaysia calendar day as YYYY-MM-DD.");
    const property = await listingForSlots(ref, ctx);
    const requestedAgent = argText(args, "agentId");
    if (requestedAgent && ctx.role === "AGENT" && requestedAgent !== ctx.userId) throw new Error("Agents can only look up their own viewing slots.");
    const agentId = requestedAgent ?? property.agentId;
    if (!agentId) throw new Error("This listing has no agent, so it has no viewing availability.");

    const found = await listAvailableSlots({ agentId, date, propertyId: property.id });
    const slots = found.map((slot) => {
      const at = new Date(slot.start);
      return {
        startsAt: at.toISOString(),
        label: slotLabel(at),
        available: Boolean(slot.available),
        ...(slot.reason ? { reason: clip(slot.reason, 160) } : {}),
      };
    });
    const open = slots.filter((slot) => slot.available).length;
    const mode = parseChoice(args.mode, ["booking", "reschedule"], "slot picker mode") === "reschedule" ? "reschedule" : "booking";
    return {
      summary: `${open} of ${slots.length} viewing slot(s) are open for "${property.title}" on ${date} (Malaysia time). Show the slot-picker; do not book a time yourself.`,
      data: {
        kind: "viewing_slots",
        timezone: APP_TIME_ZONE,
        propertyId: property.id,
        propertyTitle: property.title,
        date,
        agentId,
        mode,
        ...(mode === "reschedule" && argText(args, "appointmentId") ? { appointmentId: argText(args, "appointmentId") } : {}),
        slots,
      },
      link: `/property/${property.slug}`,
    };
  },

  // L8 — personal / milestone calendar entries (AI never edits a viewing here).
  async calendar_entry_write(args, ctx) {
    rejectUnknownArgs(args, ["action", "id", "kind", "title", "startsAt", "endsAt", "location", "notes"]);
    const action = parseChoice(args.action, ["create", "update", "move", "cancel"], "calendar action");
    if (!action) throw new Error("action is required — create | update | move | cancel");
    const id = argText(args, "id");
    if (action !== "create" && !id) throw new Error("id is required for update, move and cancel.");

    const current = id && action !== "create" ? await entryRow(id, ctx) : null;
    const before = current ? entryInputFrom(current) : undefined;

    if (action === "cancel" && current) {
      if (ctx.dryRun) return preflightPassed({ target: { label: current.name ?? "Calendar entry" }, before: { status: current.status, title: current.name }, notes: ["The entry will be removed from your calendar."] });
      await deleteCalendarEntry(id!, calendarActor(ctx));
      return { summary: `Calendar entry "${current.name ?? id}" removed.`, link: CALENDAR_LINK[ctx.role] };
    }
    if (action === "cancel") throw new Error(`Calendar entry "${id}" not found among your entries.`);

    const kind = parseChoice(
      args.kind ?? (action !== "create" ? before?.kind : undefined),
      CALENDAR_ENTRY_KINDS,
      "calendar entry kind",
    );
    if (!kind) throw new Error("kind is required for a new entry — PERSONAL | MEETING | MILESTONE | BUSY | OWN_ENTRY");
    if (ctx.role === "USER" && !(MEMBER_ENTRY_KINDS as readonly string[]).includes(kind)) {
      throw new Error("Members can add only PERSONAL or MILESTONE calendar entries. Ask an agent about viewings and meetings.");
    }

    const startsAt = action === "move"
      ? futureIso(args, "startsAt")
      : futureIso(args, "startsAt", action === "create");
    const input = validateEntryInput({
      kind,
      title: args.title ?? before?.title,
      startsAt: startsAt ?? before?.startsAt,
      endsAt: has(args, "endsAt") ? args.endsAt : before?.endsAt,
      location: has(args, "location") ? args.location : before?.location,
      notes: has(args, "notes") ? args.notes : before?.notes,
    });
    if (!input) throw new Error("A calendar entry needs a title (2-120 chars), a valid future startsAt, and an endsAt later than startsAt if given.");
    // validateEntryInput's shared type also allows VIEWING; the service accepts only entry kinds.
    const serviceInput: ServiceCalendarEntryInput = {
      kind: kind as CalendarEntryKind,
      title: input.title,
      startsAt: input.startsAt,
      endsAt: input.endsAt,
      location: input.location,
      notes: input.notes,
    };

    if (ctx.dryRun) {
      return preflightPassed({
        target: { label: input.title, href: CALENDAR_LINK[ctx.role] },
        before: action === "create" ? {} : before,
      });
    }
    if (action === "create") {
      const made = await createCalendarEntry(serviceInput, calendarActor(ctx));
      return { summary: `Calendar entry "${input.title}" created for ${whenText(new Date(input.startsAt))}.`, link: CALENDAR_LINK[ctx.role], data: { id: made.id } };
    }
    await updateCalendarEntry(id!, serviceInput, calendarActor(ctx));
    return {
      summary: action === "move"
        ? `Calendar entry "${input.title}" moved to ${whenText(new Date(input.startsAt))}.`
        : `Calendar entry "${input.title}" updated.`,
      link: CALENDAR_LINK[ctx.role],
    };
  },

  // L3 extended: keep the old viewing moves, add PROPOSED / NO_SHOW through the booking services.
  async appointment_update(args, ctx) {
    if (ctx.role === "USER") {
      // Old member cards stored before viewing_cancel existed still mean "cancel my own viewing".
      rejectUnknownArgs(args, ["id", "status", "responseNote"]);
      const id = argText(args, "id");
      if (!id) throw new Error("id (viewing request id) is required");
      const row = await viewingRow(id, ctx);
      if (!REQUESTER_CANCELLABLE_STATUSES.includes(row.status)) throw new Error(`A ${codeLabel(row.status)} viewing cannot be cancelled.`);
      if (ctx.dryRun) return preflightPassed({ target: { label: `Viewing of ${row.property?.title ?? id}` }, before: { status: row.status } });
      await cancelOwnViewing(id, "CANCELLED", actor(ctx));
      return { summary: `Your viewing request was cancelled.`, link: VIEWING_LINK[ctx.role] };
    }

    rejectUnknownArgs(args, ["id", "status", "responseNote", "reason", "proposedAt"]);
    const id = argText(args, "id");
    if (!id) throw new Error("id (viewing request id) is required");
    const status = parseChoice(args.status, APPOINTMENT_STATUSES, "viewing status", STATUS_WORDS);
    if (!status) throw new Error("status is required — SCHEDULED | DECLINED | COMPLETED | CANCELLED | PROPOSED | NO_SHOW");
    if (ctx.role === "AGENT") await assertActiveAgent(ctx.userId);
    const row = await viewingRow(id, ctx);
    assertStatusMove(APPOINTMENT_STATUS_FLOW, row.status, status, "viewing request");
    if (status === "SCHEDULED" && row.preferredAt.getTime() < Date.now() && row.status !== "PROPOSED") {
      throw new Error(`The requested slot (${whenText(row.preferredAt)}) is in the past — ask for a new time.`);
    }
    const note = reasonText(args, "responseNote", status === "PROPOSED" || status === "DECLINED" || status === "CANCELLED");

    if (status === "PROPOSED") {
      const proposedAt = futureIso(args, "proposedAt");
      if (ctx.dryRun) return preflightPassed({ target: { label: `Viewing request from ${row.name ?? id}` }, before: { status: row.status, proposedAt: row.proposedAt?.toISOString() ?? null }, notes: ["A proposal waits for the other party to accept or decline."] });
      const result = await proposeAppointmentTime(id, { proposedAt: proposedAt!, reason: note! }, actor(ctx));
      return { summary: `Viewing from ${result.name ?? row.name ?? id}: ${codeLabel(result.from)} → PROPOSED. The other party must respond.`, link: VIEWING_LINK[ctx.role] };
    }
    if (status === "NO_SHOW") {
      if (ctx.dryRun) return preflightPassed({ target: { label: `Viewing request from ${row.name ?? id}` }, before: { status: row.status } });
      const result = await markAppointmentNoShow(id, staffActor(ctx));
      return { summary: `Viewing from ${result.name ?? row.name ?? id} marked NO_SHOW.`, link: VIEWING_LINK[ctx.role] };
    }
    if (ctx.dryRun) return preflightPassed({ target: { label: `Viewing request from ${row.name ?? id}` }, before: { status: row.status, responseNote: row.reason } });
    const result = await respondToViewing(id, { status, responseNote: note }, staffActor(ctx));
    return { summary: `Viewing request from ${result.name ?? row.name ?? id}: ${codeLabel(result.from)} → ${codeLabel(result.status)}.`, link: VIEWING_LINK[ctx.role] };
  },

  // L9 — a proposal is not a booking; the other party still has to answer.
  async appointment_propose_time(args, ctx) {
    rejectUnknownArgs(args, ["id", "proposedAt", "reason"]);
    const id = argText(args, "id");
    if (!id) throw new Error("id (viewing request id) is required");
    const proposedAt = futureIso(args, "proposedAt");
    const reason = reasonText(args, "reason", true)!;
    const row = await viewingRow(id, ctx);
    assertStatusMove(APPOINTMENT_STATUS_FLOW, row.status, "PROPOSED", "viewing request");
    if (ctx.dryRun) return preflightPassed({ target: { label: `Viewing request from ${row.name ?? id}` }, before: { status: row.status, proposedAt: row.proposedAt?.toISOString() ?? null, preferredAt: row.preferredAt.toISOString() } });
    const result = await proposeAppointmentTime(id, { proposedAt: proposedAt!, reason }, actor(ctx));
    return { summary: `Proposed ${whenText(new Date(result.proposedAt))} for viewing ${id} (${codeLabel(result.from)} → PROPOSED). It is not confirmed until answered.`, link: VIEWING_LINK[ctx.role] };
  },

  // L10 — only the party who did not propose may accept/decline.
  async appointment_respond_proposal(args, ctx) {
    rejectUnknownArgs(args, ["id", "accept", "status", "reason"]);
    const id = argText(args, "id");
    if (!id) throw new Error("id (viewing request id) is required");
    const status = args.accept === true
      ? "SCHEDULED"
      : args.accept === false
        ? "DECLINED"
        : parseChoice(args.status, RESPONSE_STATUSES, "proposal response");
    if (!status) throw new Error("accept=true|false or status=SCHEDULED|DECLINED|CANCELLED is required");
    const reason = reasonText(args, "reason", status !== "SCHEDULED");
    const row = await viewingRow(id, ctx);
    if (row.status !== "PROPOSED") throw new Error(`Viewing ${id} has no proposal to answer (status ${codeLabel(row.status)}).`);
    if (row.proposedBy === ctx.userId && ctx.role !== "ADMIN") throw new Error("The person who proposed the time cannot answer their own proposal.");
    assertStatusMove(APPOINTMENT_STATUS_FLOW, row.status, status, "viewing request");
    if (ctx.dryRun) return preflightPassed({ target: { label: `Viewing request from ${row.name ?? id}` }, before: { status: row.status, proposedAt: row.proposedAt?.toISOString() ?? null } });
    const result = await respondToProposal(id, { status: status as (typeof RESPONSE_STATUSES)[number], reason }, actor(ctx));
    return {
      summary: status === "SCHEDULED"
        ? `Proposal accepted: viewing ${id} is now SCHEDULED${result.preferredAt ? ` for ${whenText(new Date(result.preferredAt))}` : ""}.`
        : `Proposal for viewing ${id} was ${codeLabel(result.status)}.`,
      link: VIEWING_LINK[ctx.role],
    };
  },

  // L11 — agent's own availability; admins may edit any agent's.
  async availability_write(args, ctx) {
    rejectUnknownArgs(args, ["agentId", "workingHours", "workingHoursStart", "workingHoursEnd", "slotMinutes", "gapMinutes", "maxPerDay", "daysOff", "minNoticeMinutes", "maxDaysAhead"]);
    const agentId = argText(args, "agentId") ?? ctx.userId;
    if (ctx.role === "AGENT") {
      await assertActiveAgent(ctx.userId);
      if (agentId !== ctx.userId) throw new Error("Agents can only change their own viewing availability.");
    }
    const current = await getAgentAvailability(agentId);
    const patch = availabilityPatch(args, current);
    if (Object.keys(patch).length === 0) throw new Error("Give at least one availability field to change.");
    if (ctx.dryRun) {
      return preflightPassed({
        target: { label: "Viewing availability" },
        before: Object.fromEntries(Object.entries(patch).map(([key]) => [key, current[key as keyof AvailabilityConfig]])),
        notes: [`All times are ${APP_TIME_ZONE}.`],
      });
    }
    const saved = await updateAgentAvailability(agentId, patch);
    return {
      summary: `Viewing availability updated: ${labelize(saved.workingHours.start)}–${labelize(saved.workingHours.end)}, ${saved.slotMinutes} min slots, ${saved.gapMinutes} min gap, max ${saved.maxPerDay}/day.`,
      link: VIEWING_LINK[ctx.role],
    };
  },

  // L12 — a confirmed appointment that was missed.
  async appointment_mark_no_show(args, ctx) {
    rejectUnknownArgs(args, ["id"]);
    if (ctx.role === "USER") throw new Error("Only the listing's agent or an admin can mark a no-show.");
    const id = argText(args, "id");
    if (!id) throw new Error("id (viewing request id) is required");
    if (ctx.role === "AGENT") await assertActiveAgent(ctx.userId);
    const row = await viewingRow(id, ctx);
    if (row.status !== "NO_SHOW") assertStatusMove(APPOINTMENT_STATUS_FLOW, row.status, "NO_SHOW", "viewing request");
    if (ctx.dryRun) return preflightPassed({ target: { label: `Viewing request from ${row.name ?? id}` }, before: { status: row.status } });
    const result = await markAppointmentNoShow(id, staffActor(ctx));
    return { summary: `Viewing ${id} from ${result.name ?? row.name ?? id} is ${codeLabel(result.status)}.`, link: VIEWING_LINK[ctx.role] };
  },
};
