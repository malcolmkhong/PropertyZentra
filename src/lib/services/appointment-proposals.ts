/** Viewing time proposals and no-show marking. */
import { db } from "@/lib/core/db";
import { auditLog } from "@/lib/core/audit";
import { formatDateTime } from "@/lib/core/format";
import {
  APPOINTMENT_STATUS_FLOW,
  REQUESTER_PROPOSABLE_STATUSES,
} from "@/lib/appointments/appointment-rules";
import {
  AppointmentError, MAX_AHEAD_MS, MINUTE_MS, assertViewing, authorizeViewingActor,
  cleanReason, dateValue, notifyBothSides, roleOf, text, via,
  type AppointmentActor,
} from "./appointment-shared";
import { assertAgentSlotAvailable, getAgentAvailability } from "./appointment-availability";

/** Propose a new time from REQUESTED or SCHEDULED. Both sides get an in-app notification. */
export async function proposeAppointmentTime(
  id: string,
  input: { proposedAt?: unknown; proposedTime?: unknown; reason?: unknown; responseNote?: unknown },
  actor: AppointmentActor,
) {
  const proposedAt = dateValue(input.proposedAt ?? input.proposedTime);
  if (!proposedAt) throw new AppointmentError("Please provide a valid proposed date and time.");
  const reason = cleanReason(input.reason ?? input.responseNote);
  if (!reason) throw new AppointmentError("A reason is required to propose a new viewing time.");
  const now = Date.now();
  if (proposedAt.getTime() <= now) throw new AppointmentError("The proposed viewing time must be in the future.");
  if (proposedAt.getTime() > now + MAX_AHEAD_MS) throw new AppointmentError("Viewings can only be proposed up to 4 months ahead.");

  const appointment = await db.appointment.findUnique({ where: { id }, select: {
    id: true, kind: true, agentId: true, userId: true, name: true, email: true, status: true,
    preferredAt: true, proposedAt: true, proposedBy: true,
  } });
  if (!appointment) throw new AppointmentError("Viewing request not found.", 404);
  assertViewing(appointment);
  authorizeViewingActor(appointment, actor, "propose");
  if (roleOf(actor) === "USER" && !REQUESTER_PROPOSABLE_STATUSES.includes(appointment.status)) {
    throw new AppointmentError(`A ${appointment.status.toLowerCase()} viewing cannot be re-proposed.`);
  }
  if (!APPOINTMENT_STATUS_FLOW[appointment.status]?.includes("PROPOSED")) {
    throw new AppointmentError(`Cannot propose a new time from ${appointment.status}.`);
  }
  if (!appointment.agentId) throw new AppointmentError("This viewing has no assigned agent.");

  const availability = await getAgentAvailability(appointment.agentId);
  const proposedEnd = new Date(proposedAt.getTime() + availability.slotMinutes * MINUTE_MS);
  await assertAgentSlotAvailable(appointment.agentId, proposedAt, proposedEnd, { excludeAppointmentId: appointment.id });

  const updated = await db.appointment.update({
    where: { id },
    data: {
      status: "PROPOSED", proposedAt, proposedBy: actor.id, reason, responseNote: reason, respondedAt: new Date(),
      endsAt: proposedEnd,
      reminder24hSentAt: null, reminder2hSentAt: null, noShowMarkedAt: null,
    },
    select: { id: true, status: true, proposedAt: true },
  });
  await notifyBothSides(
    appointment,
    "New viewing time proposed", `${actor.id === appointment.userId ? "You" : "The agent"} proposed ${formatDateTime(proposedAt)} for your viewing. Reason: ${reason}`,
    "New viewing time proposed", `${appointment.name ?? appointment.email ?? "The requester"} proposed a new viewing time: ${formatDateTime(proposedAt)}. Reason: ${reason}`,
  );
  await auditLog({
    source: roleOf(actor) === "AGENT" ? "agent" : roleOf(actor) === "ADMIN" ? "admin" : "api",
    action: "appointment_propose",
    message: `Viewing request ${id} proposed for ${proposedAt.toISOString()}`,
    meta: { appointmentId: id, proposedAt: proposedAt.toISOString(), reason, actorId: actor.id, ...via(actor) },
  });
  return {
    id: updated.id,
    from: appointment.status,
    status: "PROPOSED" as const,
    proposedAt: updated.proposedAt!.toISOString(),
    name: appointment.name,
  };
}

/** Accept or decline a PROPOSED time. Only the party who did not propose may respond. */
export async function respondToProposal(
  id: string,
  input: { accept?: unknown; status?: unknown; reason?: unknown; responseNote?: unknown },
  actor: AppointmentActor,
) {
  const rawStatus = text(input.status).toUpperCase();
  const accept = input.accept === true || rawStatus === "SCHEDULED";
  const reject = input.accept === false || rawStatus === "DECLINED" || rawStatus === "CANCELLED";
  if (accept === reject) throw new AppointmentError("Accept the proposal with accept:true, or decline it with accept:false and a reason.");
  const status = accept ? "SCHEDULED" : rawStatus === "CANCELLED" ? "CANCELLED" : "DECLINED";
  const reason = cleanReason(input.reason ?? input.responseNote);
  if (!accept && !reason) throw new AppointmentError("A reason is required to decline or cancel a proposed viewing time.");

  const appointment = await db.appointment.findUnique({ where: { id }, select: {
    id: true, kind: true, agentId: true, userId: true, name: true, email: true, status: true,
    preferredAt: true, proposedAt: true, proposedBy: true,
  } });
  if (!appointment) throw new AppointmentError("Viewing request not found.", 404);
  assertViewing(appointment);
  if (appointment.status !== "PROPOSED" || !appointment.proposedAt) {
    throw new AppointmentError("There is no proposed viewing time waiting for a response.");
  }
  if (appointment.proposedBy === actor.id && roleOf(actor) !== "ADMIN") {
    throw new AppointmentError("The other party must respond to this proposal.");
  }
  authorizeViewingActor(appointment, actor, "respond");
  if (accept && appointment.proposedAt.getTime() <= Date.now()) {
    throw new AppointmentError("The proposed viewing time is in the past. Propose a later time instead.");
  }
  if (accept && !appointment.agentId) throw new AppointmentError("This viewing has no assigned agent.");

  let proposedEnd: Date | undefined;
  if (accept && appointment.agentId) {
    const availability = await getAgentAvailability(appointment.agentId);
    proposedEnd = new Date(appointment.proposedAt.getTime() + availability.slotMinutes * MINUTE_MS);
    await assertAgentSlotAvailable(appointment.agentId, appointment.proposedAt, proposedEnd, { excludeAppointmentId: appointment.id });
  }

  const updated = await db.appointment.update({
    where: { id },
    data: {
      status,
      preferredAt: accept ? appointment.proposedAt : undefined,
      endsAt: accept ? proposedEnd : undefined,
      proposedAt: accept ? null : undefined,
      proposedBy: accept ? null : undefined,
      reason: reason ?? undefined,
      responseNote: reason ?? undefined,
      respondedAt: new Date(),
      reminder24hSentAt: accept ? null : undefined,
      reminder2hSentAt: accept ? null : undefined,
      noShowMarkedAt: accept ? null : undefined,
    },
    select: { id: true, status: true, preferredAt: true },
  });
  await notifyBothSides(
    appointment,
    accept ? "Viewing time confirmed" : "Viewing proposal declined",
    accept
      ? `The proposed time ${formatDateTime(appointment.proposedAt)} was accepted.`
      : `Your proposed viewing time was not accepted. Reason: ${reason}`,
    accept ? "Viewing time confirmed" : "Viewing proposal declined",
    accept
      ? `${appointment.name ?? appointment.email ?? "The requester"} accepted the proposed time ${formatDateTime(appointment.proposedAt)}.`
      : `The proposed time was declined. Reason: ${reason}`,
  );
  await auditLog({
    source: roleOf(actor) === "AGENT" ? "agent" : roleOf(actor) === "ADMIN" ? "admin" : "api",
    action: "appointment_proposal_response",
    message: `Viewing proposal ${id} ${accept ? "accepted" : "declined"}`,
    meta: { appointmentId: id, status, reason, actorId: actor.id, ...via(actor) },
  });
  return {
    id: updated.id,
    from: "PROPOSED" as const,
    status,
    ...(accept ? { preferredAt: updated.preferredAt.toISOString() } : {}),
    name: appointment.name,
  };
}

/** Mark a confirmed viewing as NO_SHOW. Idempotent and agent-owned-listing only. */
export async function markAppointmentNoShow(id: string, actor: AppointmentActor) {
  const appointment = await db.appointment.findUnique({ where: { id }, select: {
    id: true, kind: true, agentId: true, userId: true, name: true, email: true,
    status: true, preferredAt: true, noShowMarkedAt: true,
  } });
  if (!appointment) throw new AppointmentError("Viewing request not found.", 404);
  assertViewing(appointment);
  authorizeViewingActor(appointment, actor, "manage");
  if (appointment.status === "NO_SHOW") {
    return { id: appointment.id, from: "NO_SHOW" as const, status: "NO_SHOW" as const, name: appointment.name };
  }
  if (appointment.status !== "SCHEDULED") throw new AppointmentError("Only a confirmed viewing can be marked as a no-show.");

  const updated = await db.appointment.updateMany({
    where: { id, status: "SCHEDULED", noShowMarkedAt: null },
    data: { status: "NO_SHOW", noShowMarkedAt: new Date(), respondedAt: new Date(), reason: "Marked as no-show" },
  });
  if (updated.count === 0) {
    const current = await db.appointment.findUnique({ where: { id }, select: { status: true } });
    return { id, from: (current?.status ?? "SCHEDULED") as string, status: (current?.status ?? "SCHEDULED") as "NO_SHOW", name: appointment.name };
  }
  await notifyBothSides(
    appointment,
    "Viewing marked as no-show", `Your viewing on ${formatDateTime(appointment.preferredAt)} was marked as a no-show.`,
    "Viewing marked as no-show", `${appointment.name ?? appointment.email ?? "The requester"} did not attend the viewing on ${formatDateTime(appointment.preferredAt)}.`,
  );
  await auditLog({
    source: roleOf(actor) === "ADMIN" ? "admin" : "agent",
    action: "appointment_no_show",
    message: `Viewing request ${id} marked as no-show`,
    meta: { appointmentId: id, agentId: actor.id, ...via(actor) },
  });
  return { id, from: "SCHEDULED" as const, status: "NO_SHOW" as const, name: appointment.name };
}
