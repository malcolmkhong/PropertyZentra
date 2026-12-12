/**
 * Appointment lifecycle tick used by the 60-second background scheduler.
 * Every action is claimed with a conditional update, so overlapping ticks and
 * multiple Node processes cannot send duplicate reminders or double-mark a no-show.
 */
import { db } from "@/lib/core/db";
import { notifyUser } from "@/lib/notifications/notify";
import { auditLog } from "@/lib/core/audit";
import { formatDateTime } from "@/lib/core/format";
import { VIEWING_KIND } from "@/lib/appointments/appointment-rules";

const HOUR_MS = 60 * 60 * 1000;
const MINUTE_MS = 60 * 1000;
const EXPIRE_AFTER_MS = 24 * HOUR_MS;
const EXPIRED_REASON = "Automatically declined after 24 hours without a response.";
const NO_SHOW_REASON = "Marked as no-show 15 minutes after the scheduled start.";

type Row = {
  id: string;
  agentId: string | null;
  userId: string | null;
  name: string | null;
  email: string | null;
  preferredAt: Date;
};

async function notifyBoth(
  row: Row,
  requesterTitle: string,
  requesterBody: string,
  agentTitle: string,
  agentBody: string,
) {
  if (row.userId) {
    await notifyUser(row.userId, requesterTitle, requesterBody, "/account/viewings", "APPOINTMENT");
  }
  if (row.agentId) {
    await notifyUser(row.agentId, agentTitle, agentBody, "/agent/appointments", "APPOINTMENT");
  }
}

/** REQUESTED rows unanswered for 24h are declined with an audit reason. */
export async function expireUnansweredRequests(now: Date = new Date()): Promise<number> {
  const cutoff = new Date(now.getTime() - EXPIRE_AFTER_MS);
  const rows = await db.appointment.findMany({
    where: { kind: VIEWING_KIND, status: "REQUESTED", createdAt: { lte: cutoff } },
    select: { id: true, agentId: true, userId: true, name: true, email: true, preferredAt: true },
  });
  let count = 0;
  for (const row of rows) {
    const claimed = await db.appointment.updateMany({
      where: { id: row.id, status: "REQUESTED", createdAt: { lte: cutoff } },
      data: { status: "DECLINED", reason: EXPIRED_REASON, responseNote: EXPIRED_REASON, respondedAt: now, proposedAt: null, proposedBy: null },
    });
    if (claimed.count !== 1) continue;
    count++;
    await notifyBoth(
      row,
      "Viewing request expired",
      `Your viewing request for ${formatDateTime(row.preferredAt)} expired after 24 hours without a response.`,
      "Viewing request expired",
      `The viewing request from ${row.name ?? row.email ?? "a guest"} for ${formatDateTime(row.preferredAt)} expired after 24 hours.`,
    );
    await auditLog({
      source: "scheduler",
      action: "appointment_expire",
      message: `Viewing request ${row.id} expired after 24 hours`,
      meta: { appointmentId: row.id, reason: EXPIRED_REASON },
    });
  }
  return count;
}

type ReminderKey = "reminder24hSentAt" | "reminder2hSentAt";

async function sendReminders(
  key: ReminderKey,
  hoursBefore: number,
  now: Date,
): Promise<number> {
  const end = new Date(now.getTime() + (hoursBefore + 1) * HOUR_MS);
  const flagWhere = key === "reminder24hSentAt" ? { reminder24hSentAt: null } : { reminder2hSentAt: null };
  const flagData = key === "reminder24hSentAt" ? { reminder24hSentAt: now } : { reminder2hSentAt: now };
  const rows = await db.appointment.findMany({
    where: {
      kind: VIEWING_KIND,
      status: "SCHEDULED",
      preferredAt: { gt: now, lte: end },
      ...flagWhere,
    },
    select: { id: true, agentId: true, userId: true, name: true, email: true, preferredAt: true },
  });
  let count = 0;
  const label = hoursBefore === 24 ? "24-hour" : "2-hour";
  for (const row of rows) {
    const claimed = await db.appointment.updateMany({
      where: { id: row.id, status: "SCHEDULED", preferredAt: { gt: now, lte: end }, ...flagWhere },
      data: flagData,
    });
    if (claimed.count !== 1) continue;
    count++;
    const when = formatDateTime(row.preferredAt);
    await notifyBoth(
      row,
      `Viewing ${label} reminder`,
      `Reminder: your viewing is scheduled for ${when}.`,
      `Viewing ${label} reminder`,
      `Reminder: viewing with ${row.name ?? row.email ?? "a guest"} is scheduled for ${when}.`,
    );
    await auditLog({
      source: "scheduler",
      action: "appointment_reminder",
      message: `Sent ${label} reminder for viewing ${row.id}`,
      meta: { appointmentId: row.id, hoursBefore, sentAt: now.toISOString() },
    });
  }
  return count;
}

/** SCHEDULED rows 15 minutes past their start become NO_SHOW exactly once. */
export async function markOverdueNoShows(now: Date = new Date()): Promise<number> {
  const cutoff = new Date(now.getTime() - 15 * MINUTE_MS);
  const rows = await db.appointment.findMany({
    where: { kind: VIEWING_KIND, status: "SCHEDULED", preferredAt: { lte: cutoff }, noShowMarkedAt: null },
    select: { id: true, agentId: true, userId: true, name: true, email: true, preferredAt: true },
  });
  let count = 0;
  for (const row of rows) {
    const claimed = await db.appointment.updateMany({
      where: { id: row.id, status: "SCHEDULED", noShowMarkedAt: null },
      data: { status: "NO_SHOW", noShowMarkedAt: now, respondedAt: now, reason: NO_SHOW_REASON, responseNote: NO_SHOW_REASON },
    });
    if (claimed.count !== 1) continue;
    count++;
    const when = formatDateTime(row.preferredAt);
    await notifyBoth(
      row,
      "Viewing marked as no-show",
      `Your viewing scheduled for ${when} was marked as a no-show.`,
      "Viewing marked as no-show",
      `${row.name ?? row.email ?? "The guest"} did not attend the viewing scheduled for ${when}.`,
    );
    await auditLog({
      source: "scheduler",
      action: "appointment_no_show",
      message: `Viewing ${row.id} marked as no-show by lifecycle tick`,
      meta: { appointmentId: row.id, noShowMarkedAt: now.toISOString() },
    });
  }
  return count;
}

export type LifecycleTickResult = {
  expired: number;
  reminders24h: number;
  reminders2h: number;
  noShows: number;
};

/** One full lifecycle tick. Safe to call every 60 seconds from multiple processes. */
export async function runAppointmentLifecycleTick(now: Date = new Date()): Promise<LifecycleTickResult> {
  const expired = await expireUnansweredRequests(now);
  const reminders24h = await sendReminders("reminder24hSentAt", 24, now);
  const reminders2h = await sendReminders("reminder2hSentAt", 2, now);
  const noShows = await markOverdueNoShows(now);
  return { expired, reminders24h, reminders2h, noShows };
}

export default runAppointmentLifecycleTick;
