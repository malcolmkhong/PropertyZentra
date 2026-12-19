/** Agent availability, slot generation and conflict checks for viewing bookings. */
import { db } from "@/lib/core/db";
import { malaysiaDayRange, malaysiaIsoDate } from "@/lib/core/format";
import {
  ACTIVE_VIEWING_STATUSES,
  AVAILABILITY_TIME_ZONE,
  CALENDAR_ENTRY_KINDS,
  DEFAULT_AVAILABILITY,
  VIEWING_KIND,
  type AvailabilityConfig,
} from "@/lib/appointments/appointment-rules";
import { AppointmentError, DAY_MS, MINUTE_MS, text } from "./appointment-shared";

export type { AvailabilityConfig };

const HHMM_RE = /^([01]\d|2[0-3]):([0-5]\d)$/;
const hhmmMinutes = (value: string) => {
  const m = HHMM_RE.exec(value);
  return m ? Number(m[1]) * 60 + Number(m[2]) : null;
};
const minutesToHhmm = (minutes: number) => `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;
const atMalaysiaTime = (day: string, minutes: number) => new Date(`${day}T${minutesToHhmm(minutes)}:00+08:00`);
const clampInt = (value: unknown, min: number, max: number, fallback: number) => {
  const n = typeof value === "number" ? value : Number(value);
  return Number.isInteger(n) ? Math.min(max, Math.max(min, n)) : fallback;
};

function parseAvailability(value: string | null | undefined): AvailabilityConfig {
  const fallback = DEFAULT_AVAILABILITY;
  if (!value) return { ...fallback, workingHours: { ...fallback.workingHours }, daysOff: [...fallback.daysOff] };
  let raw: Record<string, unknown>;
  try {
    const parsed = JSON.parse(value) as unknown;
    raw = parsed && typeof parsed === "object" ? (parsed as Record<string, unknown>) : {};
  } catch {
    return { ...fallback, workingHours: { ...fallback.workingHours }, daysOff: [...fallback.daysOff] };
  }
  const hours = raw.workingHours && typeof raw.workingHours === "object" ? (raw.workingHours as Record<string, unknown>) : {};
  const start = typeof hours.start === "string" && hhmmMinutes(hours.start) !== null ? hours.start : fallback.workingHours.start;
  const end = typeof hours.end === "string" && hhmmMinutes(hours.end) !== null && hhmmMinutes(hours.end)! > hhmmMinutes(start)! ? hours.end : fallback.workingHours.end;
  const daysOff = Array.isArray(raw.daysOff)
    ? Array.from(new Set(raw.daysOff.filter((d): d is number => Number.isInteger(d) && d >= 0 && d <= 6)))
    : [...fallback.daysOff];
  return {
    timeZone: AVAILABILITY_TIME_ZONE,
    workingHours: { start, end },
    slotMinutes: clampInt(raw.slotMinutes, 15, 240, fallback.slotMinutes),
    gapMinutes: clampInt(raw.gapMinutes, 0, 120, fallback.gapMinutes),
    maxPerDay: clampInt(raw.maxPerDay, 0, 50, fallback.maxPerDay),
    daysOff,
    minNoticeMinutes: clampInt(raw.minNoticeMinutes, 0, 10_080, fallback.minNoticeMinutes),
    maxDaysAhead: clampInt(raw.maxDaysAhead, 1, 365, fallback.maxDaysAhead),
  };
}

/** Read an agent's saved availability; null/malformed data falls back to the documented default. */
export async function getAgentAvailability(agentId: string): Promise<AvailabilityConfig> {
  const user = await db.user.findUnique({ where: { id: agentId }, select: { id: true, availability: true } });
  if (!user) throw new AppointmentError("Agent not found.", 404);
  return parseAvailability(user.availability);
}

/** Persist availability JSON on User.availability. Caller supplies only the fields to change. */
export async function updateAgentAvailability(
  agentId: string,
  input: Partial<AvailabilityConfig>,
): Promise<AvailabilityConfig> {
  const current = await getAgentAvailability(agentId);
  const next = parseAvailability(JSON.stringify({
    ...current,
    ...input,
    timeZone: AVAILABILITY_TIME_ZONE,
    workingHours: { ...current.workingHours, ...(input.workingHours ?? {}) },
  }));
  await db.user.update({ where: { id: agentId }, data: { availability: JSON.stringify(next) } });
  return next;
}

type BusyInterval = { start: number; end: number; source: "APPOINTMENT" | "HOLD"; id: string };
type SlotOptions = { excludeHoldId?: string; excludeAppointmentId?: string };

async function busyIntervals(
  agentId: string,
  from: Date,
  to: Date,
  options: SlotOptions = {},
): Promise<BusyInterval[]> {
  const now = Date.now();
  const [appointments, holds] = await Promise.all([
    db.appointment.findMany({
      where: {
        agentId,
        id: options.excludeAppointmentId ? { not: options.excludeAppointmentId } : undefined,
        preferredAt: { gte: new Date(from.getTime() - DAY_MS), lte: to },
      },
      select: { id: true, kind: true, status: true, preferredAt: true, endsAt: true },
      orderBy: { preferredAt: "asc" },
    }),
    db.appointmentHold.findMany({
      where: {
        agentId,
        id: options.excludeHoldId ? { not: options.excludeHoldId } : undefined,
        startsAt: { gte: new Date(from.getTime() - DAY_MS), lte: to },
        expiresAt: { gt: new Date(now) },
      },
      select: { id: true, startsAt: true, endsAt: true },
    }),
  ]);

  const intervals: BusyInterval[] = [];
  for (const row of appointments) {
    const isViewing = row.kind === VIEWING_KIND;
    if (isViewing && !(ACTIVE_VIEWING_STATUSES as readonly string[]).includes(row.status)) continue;
    if (!isViewing && !(CALENDAR_ENTRY_KINDS as readonly string[]).includes(row.kind)) continue;
    const start = row.preferredAt.getTime();
    const end = row.endsAt?.getTime() ?? start + DEFAULT_AVAILABILITY.slotMinutes * MINUTE_MS;
    intervals.push({ start, end, source: "APPOINTMENT", id: row.id });
  }
  for (const hold of holds) {
    intervals.push({ start: hold.startsAt.getTime(), end: hold.endsAt.getTime(), source: "HOLD", id: hold.id });
  }
  return intervals;
}

const overlaps = (aStart: number, aEnd: number, b: BusyInterval) => aStart < b.end && aEnd > b.start;

/** Validate a requested slot against working hours, days off, conflicts and max/day. */
export async function assertAgentSlotAvailable(
  agentId: string,
  start: Date,
  end: Date,
  options: SlotOptions = {},
): Promise<AvailabilityConfig> {
  const availability = await getAgentAvailability(agentId);
  const day = malaysiaIsoDate(start);
  const range = malaysiaDayRange(day);
  if (!range) throw new AppointmentError("Invalid viewing date.");
  const weekday = new Date(`${day}T12:00:00+08:00`).getUTCDay();
  if (availability.daysOff.includes(weekday)) throw new AppointmentError("The agent does not offer viewings on this day.", 409);
  const nowMs = Date.now();
  if (start.getTime() < nowMs + availability.minNoticeMinutes * MINUTE_MS) {
    throw new AppointmentError(`Viewings need at least ${availability.minNoticeMinutes} minutes notice. Please choose a later slot.`, 409);
  }
  if (range.start.getTime() > nowMs + availability.maxDaysAhead * DAY_MS) {
    throw new AppointmentError(`Viewings can only be booked up to ${availability.maxDaysAhead} day(s) ahead.`, 409);
  }

  const startMin = hhmmMinutes(availability.workingHours.start)!;
  const endMin = hhmmMinutes(availability.workingHours.end)!;
  if (start.getTime() < atMalaysiaTime(day, startMin).getTime()
    || end.getTime() > atMalaysiaTime(day, endMin).getTime()) {
    throw new AppointmentError(`Viewings are available between ${availability.workingHours.start} and ${availability.workingHours.end} (Malaysia time).`, 409);
  }

  const busy = await busyIntervals(agentId, start, end, options);
  const hit = busy.find((b) => overlaps(start.getTime(), end.getTime(), b));
  if (hit) {
    throw new AppointmentError(
      hit.source === "HOLD" ? "This viewing time has just been held by someone else. Please choose another slot." : "This viewing time is no longer available. Please choose another slot.",
      409,
    );
  }
  if (availability.maxPerDay > 0) {
    const booked = await db.appointment.count({
      where: {
        agentId,
        kind: VIEWING_KIND,
        status: { in: [...ACTIVE_VIEWING_STATUSES] },
        preferredAt: { gte: range.start, lte: range.end },
        id: options.excludeAppointmentId ? { not: options.excludeAppointmentId } : undefined,
      },
    });
    if (booked >= availability.maxPerDay) {
      throw new AppointmentError("The agent is fully booked for this day. Please choose another date.", 409);
    }
  }
  return availability;
}

export type AvailableSlot = { start: string; end: string; available: boolean; reason?: string };

/**
 * Slots for one Malaysia calendar day. Returns every grid slot with an available flag.
 * propertyId is accepted for AI-agent convenience; conflicts use the agent's whole calendar.
 */
export async function listAvailableSlots(input: {
  agentId: string;
  date: string;
  propertyId?: string;
}): Promise<AvailableSlot[]> {
  const day = text(input.date);
  const range = malaysiaDayRange(day);
  if (!range) throw new AppointmentError("date must be a valid YYYY-MM-DD date.");
  const agentId = text(input.agentId);
  if (!agentId) throw new AppointmentError("agentId is required.");

  const availability = await getAgentAvailability(agentId);
  const todayStart = malaysiaDayRange(malaysiaIsoDate(new Date()))!.start;
  const dayIndex = Math.round((range.start.getTime() - todayStart.getTime()) / DAY_MS);
  if (dayIndex < 0 || dayIndex > availability.maxDaysAhead) return [];

  const weekday = new Date(`${day}T12:00:00+08:00`).getUTCDay();
  if (availability.daysOff.includes(weekday)) return [];

  const startMin = hhmmMinutes(availability.workingHours.start)!;
  const endMin = hhmmMinutes(availability.workingHours.end)!;
  const noticeAt = Date.now() + availability.minNoticeMinutes * MINUTE_MS;
  const busy = await busyIntervals(agentId, range.start, range.end);
  const dayAppointments = await db.appointment.count({
    where: {
      agentId,
      kind: VIEWING_KIND,
      status: { in: [...ACTIVE_VIEWING_STATUSES] },
      preferredAt: { gte: range.start, lte: range.end },
    },
  });
  const full = availability.maxPerDay > 0 && dayAppointments >= availability.maxPerDay;

  const slots: AvailableSlot[] = [];
  for (let minute = startMin; minute + availability.slotMinutes <= endMin; minute += availability.slotMinutes + availability.gapMinutes) {
    const start = atMalaysiaTime(day, minute);
    const end = new Date(start.getTime() + availability.slotMinutes * MINUTE_MS);
    const isoStart = start.toISOString();
    const isoEnd = end.toISOString();
    if (start.getTime() < noticeAt) {
      slots.push({ start: isoStart, end: isoEnd, available: false, reason: "Too soon to book" });
      continue;
    }
    if (full) {
      slots.push({ start: isoStart, end: isoEnd, available: false, reason: "Agent is fully booked for this day" });
      continue;
    }
    const hit = busy.find((b) => overlaps(start.getTime(), end.getTime(), b));
    slots.push(hit
      ? { start: isoStart, end: isoEnd, available: false, reason: hit.source === "HOLD" ? "Temporarily held" : "Already booked" }
      : { start: isoStart, end: isoEnd, available: true });
  }
  return slots;
}
