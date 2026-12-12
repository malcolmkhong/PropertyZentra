/**
 * DB-free viewing/calendar rules shared by services, API routes and the AI tools.
 * Keep this module client-safe: no Prisma, auth, notification or network imports.
 */

export const VIEWING_KIND = "VIEWING";

/** Appointment.kind values. VIEWING rows are bookings; the rest are calendar entries. */
export const APPOINTMENT_KINDS = [
  "VIEWING",
  "PERSONAL",
  "MEETING",
  "MILESTONE",
  "BUSY",
  "OWN_ENTRY",
] as const;

/** Kinds a user can create through /api/calendar/entries. VIEWING is booking-only. */
export const CALENDAR_ENTRY_KINDS = [
  "PERSONAL",
  "MEETING",
  "MILESTONE",
  "BUSY",
  "OWN_ENTRY",
] as const;

export type AppointmentKind = (typeof APPOINTMENT_KINDS)[number];
export type CalendarEntryKind = (typeof CALENDAR_ENTRY_KINDS)[number];

export const APPOINTMENT_STATUSES = [
  "REQUESTED",
  "PROPOSED",
  "SCHEDULED",
  "COMPLETED",
  "CANCELLED",
  "DECLINED",
  "NO_SHOW",
] as const;

/** Statuses that still occupy an agent's calendar. */
export const ACTIVE_VIEWING_STATUSES = ["REQUESTED", "PROPOSED", "SCHEDULED"] as const;

/** Agent/admin moves. Requester cancellation is tracked separately below. */
export const APPOINTMENT_STATUS_FLOW: Readonly<Record<string, readonly string[]>> = {
  REQUESTED: ["SCHEDULED", "DECLINED", "PROPOSED"],
  SCHEDULED: ["COMPLETED", "CANCELLED", "PROPOSED", "NO_SHOW"],
  PROPOSED: ["SCHEDULED", "DECLINED", "CANCELLED"],
};

/** The requester may cancel their own request at these stages. */
export const REQUESTER_CANCELLABLE_STATUSES: readonly string[] = [
  "REQUESTED",
  "SCHEDULED",
  "PROPOSED",
];

/** Statuses a requester may actively propose a new time from. */
export const REQUESTER_PROPOSABLE_STATUSES: readonly string[] = ["REQUESTED", "SCHEDULED"];

/** Note stored when the requester cancels; their own pages hide it as an agent reply. */
export const REQUESTER_CANCEL_NOTE = "Cancelled by requester";

// --- Viewing availability -------------------------------------------------

export const AVAILABILITY_TIME_ZONE = "Asia/Kuala_Lumpur";

export type AvailabilityConfig = {
  timeZone: typeof AVAILABILITY_TIME_ZONE;
  /** 24-hour HH:mm. */
  workingHours: { start: string; end: string };
  /** Length of one bookable slot. */
  slotMinutes: number;
  /** Clear time kept between consecutive appointments. */
  gapMinutes: number;
  /** Maximum active viewings per agent per Malaysia day; 0 = unlimited. */
  maxPerDay: number;
  /** 0 = Sunday … 6 = Saturday. */
  daysOff: number[];
  /** Slots starting sooner than this are not offered. */
  minNoticeMinutes: number;
  /** Furthest date offered from today. */
  maxDaysAhead: number;
};

/** Applied when User.availability is null, malformed or partially saved. */
export const DEFAULT_AVAILABILITY: AvailabilityConfig = {
  timeZone: AVAILABILITY_TIME_ZONE,
  workingHours: { start: "09:00", end: "18:00" },
  slotMinutes: 60,
  gapMinutes: 15,
  maxPerDay: 6,
  daysOff: [0, 6],
  minNoticeMinutes: 60,
  maxDaysAhead: 120,
};

export const VIEWING_DAILY_CAPS_KEY = "viewingDailyCaps";

export const DEFAULT_VIEWING_DAILY_CAPS: Readonly<Record<string, number>> = {
  Basic: 5,
  Advanced: 10,
  Investor: 20,
};

/** Decline/cancel/propose must always carry a caller-supplied reason. */
export function reasonRequired(status: string): boolean {
  return status === "DECLINED" || status === "CANCELLED";
}
