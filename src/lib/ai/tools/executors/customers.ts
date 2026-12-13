/**
 * Customer writes — enquiries, viewings, leads and system notifications (reads: customer-reads.ts),
 * including a member's own viewing request / enquiry on a listing (the listing page's forms).
 * Writes go through the same services as the portal routes (services/leads, appointments, enquiries);
 * a preflight (ctx.dryRun) checks existence and ownership before an approval is queued.
 */
import { db } from "@/lib/core/db";
import { LEAD_SOURCES, LEAD_STATUSES, LEAD_STATUS_WORDS, createLead, leadSourceLabel, leadStatusLabel, updateLead, type LeadActor } from "@/lib/services/leads";
import { APPOINTMENT_STATUSES, APPOINTMENT_STATUS_FLOW, REQUESTER_CANCELLABLE_STATUSES, RESPONSE_NOTE_MAX, cancelOwnViewing, checkViewingRequest, requestViewing, respondToViewing } from "@/lib/services/appointments";
import { ENQUIRY_STATUSES, ENQUIRY_STATUS_FLOW, checkEnquiry, customerReply, staffReply, submitEnquiry, updateEnquiry } from "@/lib/services/enquiries";
import { parseChoice } from "@/lib/services/service-utils";
import { labelize } from "@/lib/core/format";
import { argText, has, rejectUnknownArgs, resolveUser, assertActiveAgent, assertStatusMove, preflightPassed, whenText, malaysiaDateTimeArg, resolveListing } from "./shared";
import type { ExecutorMap, ToolArgs, ToolContext, ToolResult } from "./types";

const LEAD_FIELDS = ["name", "phone", "email", "status", "source", "interest", "notes"] as const;
const LEAD_SOURCE_WORDS: Record<string, string> = { WALKIN: "WALK_IN", REFERRED: "REFERRAL", WEBSITE: "PORTAL", ONLINE: "PORTAL", PROPERTY_PORTAL: "PORTAL" };
const VIEWING_STATUS_WORDS: Record<string, string> = {
  SCHEDULE: "SCHEDULED", CONFIRM: "SCHEDULED", CONFIRMED: "SCHEDULED", ACCEPT: "SCHEDULED", ACCEPTED: "SCHEDULED", APPROVE: "SCHEDULED", APPROVED: "SCHEDULED",
  DECLINE: "DECLINED", REJECT: "DECLINED", REJECTED: "DECLINED", CANCEL: "CANCELLED", CANCELED: "CANCELLED", COMPLETE: "COMPLETED", DONE: "COMPLETED",
};
const ENQUIRY_STATUS_WORDS: Record<string, string> = { PROGRESS: "IN_PROGRESS", ONGOING: "IN_PROGRESS", REOPEN: "IN_PROGRESS", REOPENED: "IN_PROGRESS", RESOLVE: "RESOLVED", CLOSED: "RESOLVED", CLOSE: "RESOLVED", DONE: "RESOLVED" };

const LINK = { ADMIN: "/admin/enquiries", AGENT: "/agent/enquiries", USER: "/account/enquiries" } as const;

async function emailOf(ctx: ToolContext): Promise<string> {
  const me = await db.user.findUnique({ where: { id: ctx.userId }, select: { email: true } });
  if (!me) throw new Error("Your account was not found");
  return me.email;
}

/** A listing by id, slug, link or exact title (resolveListing), for the tools that act on one listing. */
async function listingByRef(ref: string | undefined, argName: string) {
  if (!ref) throw new Error(`${argName} (listing id or slug) is required`);
  const found = await resolveListing(ref);
  const property = found && (await db.property.findUnique({ where: { id: found.id }, select: { id: true, title: true, slug: true, status: true, agentId: true } }));
  if (!property) throw new Error(`Listing "${ref}" not found — pass the id or slug from a listing search`);
  return property;
}

/** The member's own contact details, sent with their viewing request or enquiry as the listing forms do. */
async function senderOf(ctx: ToolContext) {
  const me = await db.user.findUnique({ where: { id: ctx.userId }, select: { name: true, email: true, phone: true } });
  if (!me) throw new Error("Your account was not found");
  return me;
}

/** Card notes: who receives the request and which of the member's details go with it. */
async function sentNotes(agentId: string | null, sender: { name: string; email: string }, phone: string | null): Promise<string[]> {
  const agent = agentId ? await db.user.findUnique({ where: { id: agentId }, select: { name: true } }) : null;
  return [
    agent ? `Sent to the listing's agent, ${agent.name}, who is notified.` : "Sent to the PropertyZentra team (this listing has no agent).",
    `Sent as ${[sender.name, sender.email, phone].filter(Boolean).join(" · ")}.`,
  ];
}

/** Preflight: the enquiry exists and is within the caller's reach (same rule as the services). */
async function scopedInquiry(id: string, ctx: ToolContext) {
  const inquiry = await db.inquiry.findUnique({ where: { id }, select: { id: true, name: true, status: true, agentId: true, userId: true } });
  if (!inquiry) throw new Error(`Enquiry "${id}" not found`);
  if (ctx.role === "AGENT" && inquiry.agentId !== ctx.userId) throw new Error("You can only act on enquiries directed to you.");
  if (ctx.role === "USER" && inquiry.userId !== ctx.userId) throw new Error("You can only reply to your own enquiries.");
  return inquiry;
}

/** Preflight: the viewing request exists and is within the caller's reach. */
async function scopedViewing(id: string, ctx: ToolContext) {
  const viewing = await db.appointment.findUnique({ where: { id }, select: { id: true, name: true, status: true, agentId: true, userId: true, preferredAt: true } });
  if (!viewing) throw new Error(`Viewing request "${id}" not found`);
  if (ctx.role === "AGENT" && viewing.agentId !== ctx.userId) throw new Error("You can only manage viewing requests on your own listings.");
  if (ctx.role === "USER" && viewing.userId !== ctx.userId) throw new Error("You can only cancel your own viewing requests.");
  return viewing;
}

/** A member cancels their own REQUESTED / SCHEDULED viewing request (same rule as the account page). */
async function cancelOwnViewingRequest(args: ToolArgs, ctx: ToolContext): Promise<ToolResult> {
  rejectUnknownArgs(args, ["id", "status", "reason"]);
  const id = argText(args, "id");
  if (!id) throw new Error("id (viewing request id from your viewings list) is required");
  const reason = argText(args, "reason") ?? "Cancelled by requester";
  if (ctx.dryRun) {
    const viewing = await scopedViewing(id, ctx);
    if (!REQUESTER_CANCELLABLE_STATUSES.includes(viewing.status)) throw new Error(`A ${viewing.status.toLowerCase()} viewing can no longer be cancelled.`);
    const listing = await db.appointment.findUnique({ where: { id }, select: { property: { select: { title: true } } } });
    return preflightPassed({ target: { label: `Your viewing of "${listing?.property?.title ?? viewing.name ?? "your listing"}" on ${whenText(viewing.preferredAt)}`, href: "/account/viewings" }, before: { status: viewing.status } });
  }
  const result = await cancelOwnViewing(id, "CANCELLED", { id: ctx.userId, via: "ai_chat" }, reason);
  return { summary: `Your viewing request (${result.name}) was cancelled (it was ${labelize(result.from).toLowerCase()}). The agent was notified.`, link: "/account/viewings" };
}

export const customersExecutors: ExecutorMap = {
  // ---- Writes: enquiries (services/enquiries — same rules as the admin / agent / account routes) ----
  async enquiry_reply(args, ctx) {
    rejectUnknownArgs(args, ["inquiryId", "id", "message"]);
    const id = argText(args, "inquiryId") ?? argText(args, "id");
    if (!id) throw new Error("inquiryId is required");
    if (ctx.role === "AGENT") await assertActiveAgent(ctx.userId);
    if (ctx.dryRun) {
      const text = typeof args.message === "string" ? args.message.trim() : "";
      if (text.length < 2 || text.length > 4000) throw new Error("The reply must be 2-4000 characters.");
      const inquiry = await scopedInquiry(id, ctx);
      return preflightPassed({ target: { label: `Enquiry from ${inquiry.name}`, href: LINK[ctx.role] }, before: { status: inquiry.status } });
    }
    const actor = { id: ctx.userId, name: ctx.userName, via: "ai_chat" as const };
    const result = ctx.role === "USER"
      ? await customerReply(id, args.message, { ...actor, role: "USER" })
      : await staffReply(id, args.message, { ...actor, role: ctx.role });
    return { summary: `Reply sent on the enquiry from ${result.name} (id ${id}, status ${result.status}).`, link: LINK[ctx.role] };
  },

  async enquiry_update(args, ctx) {
    if (ctx.role === "USER") throw new Error("Members cannot change an enquiry's status");
    rejectUnknownArgs(args, ["id", "inquiryId", "status", "agent", "agentId"]);
    const id = argText(args, "id") ?? argText(args, "inquiryId");
    if (!id) throw new Error("id (enquiry id) is required");
    const status = parseChoice(args.status, ENQUIRY_STATUSES, "enquiry status", ENQUIRY_STATUS_WORDS) ?? undefined;
    const assignRef = argText(args, "agent") ?? argText(args, "agentId");
    if (!status && !assignRef) throw new Error(`Pass status (${ENQUIRY_STATUSES.join(" | ")}) and/or agent (admins only)`);
    if (ctx.role === "AGENT") await assertActiveAgent(ctx.userId);
    if (assignRef && ctx.role !== "ADMIN") throw new Error("Agents cannot reassign enquiries — ask an admin.");
    // admins name the new agent by id, email or exact name
    const assignee = assignRef ? await resolveUser(assignRef) : undefined;
    const assignTo = assignee?.id;
    if (ctx.dryRun) {
      const inquiry = await scopedInquiry(id, ctx);
      if (status) assertStatusMove(ENQUIRY_STATUS_FLOW, inquiry.status, status, "enquiry");
      if (assignee && (assignee.role !== "AGENT" || assignee.agentStatus !== "APPROVED" || assignee.status !== "ACTIVE")) throw new Error(`${assignee.name} is not an active, approved agent.`);
      if (assignee && assignee.id === inquiry.agentId && !status) throw new Error(`The enquiry is already assigned to ${assignee.name}.`);
      return preflightPassed({ target: { label: `Enquiry from ${inquiry.name}`, href: LINK[ctx.role] }, before: { status: inquiry.status, agent: inquiry.agentId } });
    }
    const result = await updateEnquiry(id, { status, assignTo }, { id: ctx.userId, name: ctx.userName, role: ctx.role, via: "ai_chat" });
    const parts = [status ? `status ${result.from} → ${result.status}` : "", result.assignee ? `assigned to ${result.assignee.name}` : ""].filter(Boolean);
    return { summary: `Enquiry from ${result.name} (id ${id}) updated: ${parts.join(", ")}.`, link: LINK[ctx.role] };
  },

  // ---- Writes: leads (services/leads — same rules as /api/agent/leads) ----
  async lead_write(args, ctx) {
    if (ctx.role === "USER") throw new Error("Leads are only available to agents");
    rejectUnknownArgs(args, ["id", "agent", ...LEAD_FIELDS]);
    if (ctx.role === "AGENT") await assertActiveAgent(ctx.userId);
    const body: Record<string, unknown> = {};
    for (const k of LEAD_FIELDS) {
      if (!has(args, k)) continue;
      body[k] = k === "source" ? parseChoice(args[k], LEAD_SOURCES, "lead source", LEAD_SOURCE_WORDS)
        : k === "status" ? parseChoice(args[k], LEAD_STATUSES, "lead status", LEAD_STATUS_WORDS)
        : args[k];
    }
    const actor: LeadActor = { id: ctx.userId, email: await emailOf(ctx), role: ctx.role, via: "ai_chat" };
    const link = ctx.role === "AGENT" ? "/agent/leads" : undefined;
    const id = argText(args, "id");
    const agentRef = argText(args, "agent");

    if (id) {
      if (agentRef) throw new Error("agent only applies when creating a lead — a lead's owner cannot be changed");
      if (ctx.dryRun) {
        const lead = await db.lead.findUnique({ where: { id } });
        if (!lead) throw new Error(`Lead "${id}" not found — list your leads to get its id`);
        if (ctx.role === "AGENT" && lead.agentId !== ctx.userId) throw new Error("You can only access your own leads.");
        return preflightPassed({ target: { label: `Lead ${lead.name}`, href: link }, before: lead });
      }
      const { lead, previousStatus } = await updateLead(id, body, actor);
      return { summary: `Lead "${lead.name}" (id ${lead.id}) updated${lead.status !== previousStatus ? ` (${leadStatusLabel(previousStatus)} → ${leadStatusLabel(lead.status)})` : ""}.`, link };
    }
    let agentId = ctx.userId;
    if (ctx.role === "ADMIN") {
      if (!agentRef) throw new Error("Leads belong to an agent — pass agent (id, email or exact name of an approved agent) to create one");
      const agent = await resolveUser(agentRef);
      if (agent.role !== "AGENT" || agent.agentStatus !== "APPROVED" || agent.status !== "ACTIVE") throw new Error(`${agent.name} is not an active, approved agent`);
      agentId = agent.id;
    } else if (agentRef) {
      throw new Error("Agents create leads for themselves — omit agent");
    }
    if (ctx.dryRun) {
      if (!argText(args, "name")) throw new Error("Name is required.");
      return preflightPassed({ target: { label: `New lead ${argText(args, "name")}`, href: link } });
    }
    const lead = await createLead(agentId, body, actor);
    return { summary: `Lead "${lead.name}" created (status ${leadStatusLabel(lead.status)}, source ${leadSourceLabel(lead.source)}, id ${lead.id}).`, link };
  },

  // ---- Writes: viewing requests (services/appointments — same rules as the booking / agent / account routes) ----
  async appointment_create(args, ctx) {
    if (ctx.role === "USER") throw new Error("Members book viewings from the listing page");
    rejectUnknownArgs(args, ["propertyId", "propertySlug", "preferredAt", "guestName", "guestEmail", "guestPhone", "note"]);
    if (ctx.role === "AGENT") await assertActiveAgent(ctx.userId);
    const property = await listingByRef(argText(args, "propertyId") ?? argText(args, "propertySlug"), "propertyId or propertySlug");
    const preferredAt = malaysiaDateTimeArg(args, "preferredAt");
    if (ctx.dryRun) {
      if (property.status !== "ACTIVE") throw new Error("This listing is not currently accepting viewing requests.");
      if (!property.agentId) throw new Error("This listing has no assigned agent yet.");
      const at = new Date(preferredAt ?? "");
      if (Number.isNaN(at.getTime()) || at.getTime() < Date.now()) throw new Error("preferredAt must be a valid date and time in the future.");
      return preflightPassed({ target: { label: `Viewing of "${property.title}"`, href: `/property/${property.slug}` } });
    }
    const result = await requestViewing(
      {
        propertyId: property.id,
        name: argText(args, "guestName") ?? ctx.userName,
        email: argText(args, "guestEmail") ?? (await emailOf(ctx)),
        phone: argText(args, "guestPhone"),
        preferredAt,
        note: argText(args, "note"),
      },
      { id: ctx.userId, via: "ai_chat" },
    );
    return {
      summary: `Viewing request for "${result.propertyTitle}" on ${whenText(result.preferredAt)} created (status REQUESTED, id ${result.id})${result.linkedAccount ? ", linked to the requester's account" : ""}. The listing's agent was notified.`,
      link: ctx.role === "AGENT" ? "/agent/appointments" : "/admin/enquiries",
    };
  },

  async appointment_update(args, ctx) {
    // members' cards stored before viewing_cancel existed still run (as their own cancellation)
    if (ctx.role === "USER") return cancelOwnViewingRequest(args, ctx);
    rejectUnknownArgs(args, ["id", "status", "responseNote"]);
    const id = argText(args, "id");
    if (!id) throw new Error("id (viewing request id) is required");
    const status = parseChoice(args.status, APPOINTMENT_STATUSES, "viewing status", VIEWING_STATUS_WORDS);
    if (!status) throw new Error("status is required — SCHEDULED | DECLINED | COMPLETED | CANCELLED");
    if (ctx.role === "AGENT") await assertActiveAgent(ctx.userId);
    if (ctx.dryRun) {
      const viewing = await scopedViewing(id, ctx);
      // same checks as respondToViewing: note length, status flow, confirming only an upcoming slot
      if (typeof args.responseNote === "string" && args.responseNote.trim().length > RESPONSE_NOTE_MAX) throw new Error(`The note to the requester can be at most ${RESPONSE_NOTE_MAX} characters.`);
      assertStatusMove(APPOINTMENT_STATUS_FLOW, viewing.status, status, "viewing request");
      if (status === "SCHEDULED" && viewing.preferredAt.getTime() < Date.now()) throw new Error(`The requested slot (${whenText(viewing.preferredAt)}) is in the past — ask the requester for a new request with a later time.`);
      return preflightPassed({ target: { label: `Viewing request from ${viewing.name}` }, before: { status: viewing.status } });
    }
    const result = await respondToViewing(id, { status, responseNote: args.responseNote }, { id: ctx.userId, role: ctx.role, via: "ai_chat" });
    return { summary: `Viewing request from ${result.name} updated: ${labelize(result.from)} → ${labelize(result.status)}.`, link: ctx.role === "AGENT" ? "/agent/appointments" : "/admin/enquiries" };
  },

  // the requester's own self-service (L5, allowed by default like the account page's Cancel button)
  async viewing_cancel(args, ctx) {
    if (ctx.role !== "USER") throw new Error("Only the requester cancels their own viewing request here.");
    return cancelOwnViewingRequest(args, ctx);
  },

  // ---- Member self-service on a listing (K6 / L6): the listing page's forms, same services and rules ----
  async viewing_request_create(args, ctx) {
    if (ctx.role !== "USER") throw new Error("Only members request a viewing for themselves here.");
    rejectUnknownArgs(args, ["listing", "preferredAt", "note", "holdId"]);
    const property = await listingByRef(argText(args, "listing"), "listing");
    const sender = await senderOf(ctx);
    const holdId = argText(args, "holdId") || undefined;
    const body = { propertyId: property.id, name: sender.name, email: sender.email, phone: sender.phone, preferredAt: malaysiaDateTimeArg(args, "preferredAt"), note: argText(args, "note"), holdId };
    if (ctx.dryRun) {
      const checked = await checkViewingRequest(body);
      return preflightPassed({ target: { label: `"${property.title}" on ${whenText(checked.preferredAt)}`, href: `/property/${property.slug}` }, notes: await sentNotes(property.agentId, sender, checked.phone) });
    }
    const result = await requestViewing(body, { id: ctx.userId, via: "ai_chat" });
    return {
      summary: `Viewing request for "${result.propertyTitle}" on ${whenText(result.preferredAt)} sent (status Requested, id ${result.id}). The agent was notified and will confirm the slot; it is listed under My viewings.`,
      link: "/account/viewings",
    };
  },

  async enquiry_create(args, ctx) {
    if (ctx.role !== "USER") throw new Error("Only members send enquiries on a listing here.");
    rejectUnknownArgs(args, ["listing", "message", "phone"]);
    const property = await listingByRef(argText(args, "listing"), "listing");
    const sender = await senderOf(ctx);
    const body = { type: "AGENT_CONTACT", propertyId: property.id, name: sender.name, email: sender.email, phone: argText(args, "phone") ?? sender.phone, message: args.message };
    const from = { id: ctx.userId, email: sender.email, via: "ai_chat" as const };
    if (ctx.dryRun) {
      const checked = await checkEnquiry(body, from);
      return preflightPassed({ target: { label: `"${property.title}"`, href: `/property/${property.slug}` }, notes: await sentNotes(checked.agentId, sender, checked.phone) });
    }
    const result = await submitEnquiry(body, from);
    return {
      summary: `Enquiry about "${result.propertyTitle}" sent (id ${result.id}). ${result.agentNotified ? "The listing's agent was notified" : "The PropertyZentra team will reply"}; replies appear under My enquiries.`,
      link: "/account/enquiries",
    };
  },

  async notification_send(args, ctx) {
    if (ctx.role !== "ADMIN") throw new Error("Admin access required");
    rejectUnknownArgs(args, ["title", "body", "role"]);
    const title = argText(args, "title");
    const body = argText(args, "body");
    if (!title) throw new Error("title is required");
    const role = parseChoice(args.role, ["USER", "AGENT", "ADMIN"], "role", { USERS: "USER", MEMBER: "USER", MEMBERS: "USER", AGENTS: "AGENT", ADMINS: "ADMIN" });
    const users = await db.user.findMany({ where: role ? { role } : {}, select: { id: true }, take: 500 });
    if (ctx.dryRun) return preflightPassed({ target: { label: `${users.length} account(s)${role ? ` with role ${role}` : ""}` } });
    await db.notification.createMany({ data: users.map((u) => ({ userId: u.id, type: "SYSTEM", title: title.slice(0, 180), body: body?.slice(0, 500) ?? null })) });
    return { summary: `Notification "${title}" sent to ${users.length} account(s)${role ? ` with role ${role}` : ""}.` };
  },
};