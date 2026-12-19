/** Viewing request creation and status moves shared by booking forms, routes and AI tools. */
import { db } from "@/lib/core/db";
import { notifyUser } from "@/lib/notifications/notify";
import { auditLog } from "@/lib/core/audit";
import { formatDateTime, malaysiaDayRange, malaysiaIsoDate } from "@/lib/core/format";
import { createAiChatLead } from "./leads";
import { ensureFeatureSettings } from "@/lib/settings/default-settings";
import {
  ACTIVE_VIEWING_STATUSES,
  APPOINTMENT_STATUS_FLOW,
  DEFAULT_VIEWING_DAILY_CAPS,
  REQUESTER_CANCELLABLE_STATUSES,
  VIEWING_DAILY_CAPS_KEY,
  VIEWING_KIND,
  reasonRequired,
} from "@/lib/appointments/appointment-rules";
import {
  AppointmentError, EMAIL_RE, MAX_AHEAD_MS, MINUTE_MS, NAME_MAX, NAME_MIN,
  NOTICE_TITLE, RESPONSE_NOTE_MAX, assertViewing, cleanReason, dateValue, text, via,
  type AppointmentActor,
} from "./appointment-shared";
import { assertAgentSlotAvailable, getAgentAvailability } from "./appointment-availability";

export type ViewingRequest = {
  propertyId?: unknown;
  name?: unknown;
  email?: unknown;
  phone?: unknown;
  preferredAt?: unknown;
  note?: unknown;
  /** Optional short-lived hold id from POST /api/appointments/holds. */
  holdId?: unknown;
};

function parseStringMap(value: string | undefined): Record<string, string> {
  if (!value) return {};
  try {
    const parsed = JSON.parse(value) as Record<string, unknown>;
    const out: Record<string, string> = {};
    for (const [key, val] of Object.entries(parsed ?? {})) {
      if (typeof val === "string" && val.trim()) out[key] = val.trim();
    }
    return out;
  } catch {
    return {};
  }
}

/** Daily viewing cap for the account found by email. Guests are not capped. */
async function dailyViewingCap(userId: string, role: string): Promise<number> {
  await ensureFeatureSettings();
  const rows = await db.setting.findMany({
    where: { key: { in: [VIEWING_DAILY_CAPS_KEY, "tierAssignments", "tierDefaults"] } },
    select: { key: true, value: true },
  });
  const byKey = new Map(rows.map((row) => [row.key, row.value]));
  let caps: Record<string, unknown> = {};
  try {
    const parsed = JSON.parse(byKey.get(VIEWING_DAILY_CAPS_KEY) ?? "{}") as unknown;
    if (parsed && typeof parsed === "object") caps = parsed as Record<string, unknown>;
  } catch {
    // corrupted setting falls back to the documented defaults
  }
  const assignments = parseStringMap(byKey.get("tierAssignments"));
  const defaults = parseStringMap(byKey.get("tierDefaults"));
  const tier = assignments[userId] ?? defaults[role] ?? "Basic";
  const configured = caps[tier] ?? DEFAULT_VIEWING_DAILY_CAPS[tier] ?? DEFAULT_VIEWING_DAILY_CAPS.Basic;
  return Number.isInteger(configured) && Number(configured) >= 0 ? Number(configured) : DEFAULT_VIEWING_DAILY_CAPS.Basic;
}

/**
 * Booking checks, without writing (the AI preflight uses it too): ACTIVE listing with
 * an agent, a slot inside availability with no conflicting appointment/live hold, not
 * on the requester's own listing, one open request per listing/email, and daily tier cap.
 */
export async function checkViewingRequest(body: ViewingRequest) {
  const name = text(body.name);
  if (name.length < NAME_MIN || name.length > NAME_MAX) throw new AppointmentError("Please provide your full name.");
  const email = text(body.email).toLowerCase();
  if (!EMAIL_RE.test(email)) throw new AppointmentError("Please provide a valid email address.");
  const phone = text(body.phone) || null;
  if (phone && phone.length > 40) throw new AppointmentError("Phone number is too long.");
  const propertyId = text(body.propertyId);
  if (!propertyId) throw new AppointmentError("A property reference is required.");

  const property = await db.property.findUnique({
    where: { id: propertyId },
    select: { id: true, title: true, slug: true, agentId: true, status: true },
  });
  if (!property) throw new AppointmentError("This property was not found.");
  if (property.status !== "ACTIVE") throw new AppointmentError("This listing is not currently accepting viewing requests.");
  const agentId = property.agentId;
  if (!agentId) throw new AppointmentError("This listing has no assigned agent yet. Please use the general enquiry form.");
  const agent = await db.user.findUnique({
    where: { id: agentId },
    select: { role: true, status: true, agentStatus: true, licenseVerificationStatus: true, licenseVerificationExpiresAt: true },
  });
  const { isLicenseVerificationActive } = await import("@/lib/auth/permissions");
  if (!agent || agent.role !== "AGENT" || agent.status !== "ACTIVE" || agent.agentStatus !== "APPROVED" || !isLicenseVerificationActive(agent)) {
    throw new AppointmentError("This listing's agent is not currently accepting viewing requests. Please use the general enquiry form.", 409);
  }

  const preferredAt = dateValue(body.preferredAt);
  if (!preferredAt) throw new AppointmentError("Please pick a preferred date and time for the viewing.");
  const now = Date.now();
  if (preferredAt.getTime() < now) throw new AppointmentError("The preferred viewing time must be in the future.");
  if (preferredAt.getTime() > now + MAX_AHEAD_MS) throw new AppointmentError("Viewings can only be requested up to 4 months ahead.");

  const note = text(body.note).slice(0, 1000) || null;
  const owner = await db.user.findUnique({ where: { email }, select: { id: true, role: true } });
  const userId = owner?.id ?? null;
  if (userId && userId === agentId) throw new AppointmentError("You cannot request a viewing of your own listing.");

  const open = await db.appointment.findFirst({
    where: {
      propertyId: property.id,
      email,
      status: { in: [...ACTIVE_VIEWING_STATUSES] },
      preferredAt: { gte: new Date(now) },
    },
    select: { status: true, preferredAt: true },
  });
  if (open) {
    throw new AppointmentError(
      `There is already an open viewing request for this listing from this email (${open.status === "PROPOSED" ? "a new time was proposed" : open.status === "SCHEDULED" ? "confirmed" : "waiting for the agent"}, ${formatDateTime(open.preferredAt)}). Cancel it first to ask for another time.`,
      409,
    );
  }

  if (userId) {
    const cap = await dailyViewingCap(userId, owner!.role);
    const range = malaysiaDayRange(malaysiaIsoDate(new Date()))!;
    const used = await db.appointment.count({
      where: { userId, kind: VIEWING_KIND, createdAt: { gte: range.start, lte: range.end } },
    });
    if (used >= cap) {
      throw new AppointmentError(
        cap === 0
          ? "Your tier does not include online viewing requests."
          : `You have reached today's limit of ${cap} viewing request${cap === 1 ? "" : "s"}. Please try again tomorrow.`,
        429,
      );
    }
  }

  const holdId = text(body.holdId) || null;
  let hold: { id: string; userId: string; agentId: string; startsAt: Date; endsAt: Date; expiresAt: Date } | null = null;
  if (holdId) {
    if (!userId) throw new AppointmentError("Sign in to use a held viewing slot.", 409);
    hold = await db.appointmentHold.findUnique({ where: { id: holdId } });
    if (!hold || hold.expiresAt.getTime() <= now || hold.agentId !== agentId
      || hold.userId !== userId || hold.startsAt.getTime() !== preferredAt.getTime()) {
      throw new AppointmentError("This viewing slot hold has expired. Please choose a time again.", 409);
    }
  }

  const slotLength = (await getAgentAvailability(agentId)).slotMinutes * MINUTE_MS;
  await assertAgentSlotAvailable(agentId, preferredAt, new Date(preferredAt.getTime() + slotLength), {
    excludeHoldId: hold?.id,
  });

  return {
    property: { ...property, agentId },
    userId, name, email, phone, preferredAt,
    endsAt: new Date(preferredAt.getTime() + slotLength),
    note, holdId,
  };
}

/** Store a viewing request; a supplied hold is consumed in the same transaction. */
export async function requestViewing(body: ViewingRequest, actor?: AppointmentActor) {
  const checked = await checkViewingRequest(body);
  const { property, userId, name, email, phone, preferredAt, endsAt, note, holdId } = checked;

  const appointment = await db.$transaction(async (tx) => {
    const created = await tx.appointment.create({
      data: {
        kind: VIEWING_KIND,
        propertyId: property.id,
        agentId: property.agentId,
        userId,
        name,
        email,
        phone,
        preferredAt,
        endsAt,
        note,
      },
      select: { id: true },
    });
    if (holdId) {
      if (!userId) throw new AppointmentError("Sign in to use a held viewing slot.", 409);
      const consumed = await tx.appointmentHold.deleteMany({
        where: { id: holdId, userId, expiresAt: { gt: new Date() } },
      });
      if (consumed.count !== 1) throw new AppointmentError("This viewing slot hold has expired. Please choose a time again.", 409);
    }
    return created;
  });

  await notifyUser(property.agentId, "New viewing request", `${name} requested a viewing of "${property.title}".`, "/agent/appointments", "APPOINTMENT");
  await auditLog({
    source: "api",
    action: "appointment_create",
    message: "New viewing request submitted",
    meta: { appointmentId: appointment.id, propertyId: property.id, agentId: property.agentId, hasAccount: Boolean(userId), holdId, ...(actor ? { by: actor.id, ...via(actor) } : {}) },
  });
  if (actor?.via === "ai_chat") {
    await createAiChatLead({
      agentId: property.agentId, name, email, phone, interest: property.title,
      notes: `From the AI chat: viewing request for "${property.title}" on ${formatDateTime(preferredAt)}.${note ? ` Note: ${note}` : ""}`,
    });
  }
  return { id: appointment.id, propertyTitle: property.title, preferredAt, linkedAccount: Boolean(userId) };
}

/** PATCH /api/agent/appointments/[id]. Decline/cancel require a reason. */
export async function respondToViewing(
  id: string,
  input: { status?: unknown; responseNote?: unknown; reason?: unknown },
  actor: AppointmentActor & { role: "AGENT" | "ADMIN" },
) {
  const status = text(input.status);
  const reason = cleanReason(input.reason ?? input.responseNote);
  if (reason && reason.length > RESPONSE_NOTE_MAX) {
    throw new AppointmentError(`The note to the requester can be at most ${RESPONSE_NOTE_MAX} characters.`);
  }
  if (reasonRequired(status) && !reason) throw new AppointmentError("A reason is required to decline or cancel a viewing request.");

  const appointment = await db.appointment.findUnique({ where: { id }, select: {
    id: true, kind: true, agentId: true, status: true, userId: true, name: true, preferredAt: true,
  } });
  if (!appointment) throw new AppointmentError("Viewing request not found.", 404);
  assertViewing(appointment);
  if (actor.role === "AGENT" && appointment.agentId !== actor.id) throw new AppointmentError("You can only manage viewing requests on your own listings.", 403);
  if (!APPOINTMENT_STATUS_FLOW[appointment.status]?.includes(status)) throw new AppointmentError(`Cannot change status from ${appointment.status} to ${status}.`);
  if (status === "PROPOSED") throw new AppointmentError("Use proposeAppointmentTime with a proposed time and reason.");
  if (status === "NO_SHOW") throw new AppointmentError("Use markAppointmentNoShow to record a no-show.");
  if (status === "SCHEDULED" && new Date(appointment.preferredAt).getTime() < Date.now()) {
    throw new AppointmentError("The requested slot is in the past. Ask the requester to submit a new request with a later time.");
  }

  const updated = await db.appointment.update({
    where: { id },
    data: {
      status,
      responseNote: reason ?? undefined,
      reason: reasonRequired(status) ? reason : undefined,
      respondedAt: new Date(),
      proposedAt: status === "SCHEDULED" ? null : undefined,
      proposedBy: status === "SCHEDULED" ? null : undefined,
    },
    select: { id: true, status: true },
  });
  if (appointment.userId) {
    await notifyUser(appointment.userId, NOTICE_TITLE[status] ?? "Viewing request updated", reason || "Your viewing request status was updated.", "/account/viewings", "APPOINTMENT");
  }
  await auditLog({
    source: actor.role === "ADMIN" ? "admin" : "agent",
    action: "appointment_status",
    message: `Viewing request ${id} moved to ${status}`,
    meta: { ...(actor.role === "ADMIN" ? { adminId: actor.id, agentId: appointment.agentId } : { agentId: actor.id }), appointmentId: id, status, reason, ...via(actor) },
  });
  return { status: updated.status, from: appointment.status, name: appointment.name };
}

/** PATCH /api/account/appointments/[id]: requester cancel on their own viewing. */
export async function cancelOwnViewing(id: string, status: unknown, actor: AppointmentActor, reason?: unknown) {
  if (status !== "CANCELLED") throw new AppointmentError("Users can only cancel their own viewing requests.");
  const cancelReason = cleanReason(reason);
  if (!cancelReason) throw new AppointmentError("A reason is required to cancel a viewing request.");

  const appointment = await db.appointment.findUnique({ where: { id }, select: {
    id: true, kind: true, userId: true, status: true, agentId: true, name: true, email: true,
  } });
  if (!appointment) throw new AppointmentError("Viewing request not found.", 404);
  assertViewing(appointment);
  if (appointment.userId !== actor.id) throw new AppointmentError("You can only cancel your own viewing requests.", 403);
  if (!REQUESTER_CANCELLABLE_STATUSES.includes(appointment.status)) {
    throw new AppointmentError(`A ${appointment.status.toLowerCase()} viewing can no longer be cancelled.`);
  }

  await db.appointment.update({
    where: { id },
    data: {
      status: "CANCELLED", respondedAt: new Date(), responseNote: cancelReason, reason: cancelReason,
      proposedAt: null, proposedBy: null,
    },
  });
  await notifyUser(appointment.agentId ?? "", "Viewing cancelled by requester", `${appointment.name ?? appointment.email ?? "The requester"} cancelled their viewing request. Reason: ${cancelReason}`, "/agent/appointments", "APPOINTMENT");
  await auditLog({
    source: "api",
    action: "appointment_cancel",
    message: `Viewing request ${id} cancelled by requester`,
    meta: { userId: actor.id, appointmentId: id, reason: cancelReason, ...via(actor) },
  });
  return { from: appointment.status, name: appointment.name };
}
