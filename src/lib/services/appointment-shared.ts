/** Shared, DB-free helpers for the appointment services split across modules. */
import { ServiceError } from "./service-utils";
import { notifyUser } from "@/lib/notifications/notify";
import { VIEWING_KIND } from "@/lib/appointments/appointment-rules";

export const APPOINTMENT_STATUSES = [
  "REQUESTED", "PROPOSED", "SCHEDULED", "COMPLETED", "CANCELLED", "DECLINED", "NO_SHOW",
] as const;

/** A refused write; message is safe to show, status is the HTTP status the routes answer with. */
export class AppointmentError extends ServiceError {
  constructor(message: string, status = 400) { super(message, status, { component: "domain:appointments" }); }
}

/** Who acts — recorded in the audit row ("ai_chat" when the AI assistant acted). */
export type AppointmentActor = { id: string; role?: "USER" | "AGENT" | "ADMIN"; via?: "ai_chat" };
export type Role = NonNullable<AppointmentActor["role"]>;

export const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
export const NAME_MIN = 2;
export const NAME_MAX = 120;
export const MAX_AHEAD_MS = 1000 * 60 * 60 * 24 * 120; // ~4 months ahead
export const MINUTE_MS = 60_000;
export const HOUR_MS = 60 * MINUTE_MS;
export const DAY_MS = 24 * HOUR_MS;

export const RESPONSE_NOTE_MAX = 1000;

export const NOTICE_TITLE: Record<string, string> = {
  SCHEDULED: "Viewing confirmed",
  DECLINED: "Viewing request declined",
  COMPLETED: "Viewing completed",
  CANCELLED: "Viewing cancelled",
  PROPOSED: "New viewing time proposed",
  NO_SHOW: "Viewing marked as no-show",
};

export const via = (actor: AppointmentActor) => (actor.via ? { via: actor.via } : {});
export const roleOf = (actor: AppointmentActor): Role => actor.role ?? "USER";
export const text = (v: unknown) => (typeof v === "string" ? v.trim() : "");
export const cleanReason = (v: unknown) => text(v).slice(0, RESPONSE_NOTE_MAX) || null;
export const dateValue = (v: unknown) => {
  const raw = typeof v === "string" || typeof v === "number" ? v : null;
  if (raw === null) return null;
  const d = new Date(raw);
  return Number.isNaN(d.getTime()) ? null : d;
};

export function assertViewing(row: { kind: string }) {
  if (row.kind !== VIEWING_KIND) throw new AppointmentError("This calendar entry is not a viewing request.", 404);
}

export function authorizeViewingActor(
  row: { agentId: string | null; userId: string | null },
  actor: AppointmentActor,
  action: "manage" | "propose" | "respond",
) {
  const role = roleOf(actor);
  if (role === "ADMIN") return;
  if (action === "manage" || role === "AGENT") {
    if (row.agentId !== actor.id) throw new AppointmentError("You can only manage viewing requests on your own listings.", 403);
    return;
  }
  if (row.userId !== actor.id) throw new AppointmentError("You can only act on your own viewing requests.", 403);
}

export async function notifyBothSides(
  appointment: { agentId: string | null; userId: string | null; name?: string | null; email?: string | null },
  titleForRequester: string,
  bodyForRequester: string,
  titleForAgent: string,
  bodyForAgent: string,
) {
  if (appointment.userId && appointment.userId !== appointment.agentId) {
    await notifyUser(appointment.userId, titleForRequester, bodyForRequester, "/account/viewings", "APPOINTMENT");
  }
  if (appointment.agentId) {
    await notifyUser(appointment.agentId, titleForAgent, bodyForAgent, "/agent/appointments", "APPOINTMENT");
  }
}
