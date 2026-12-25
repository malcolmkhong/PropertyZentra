/**
 * Enquiry threads — the single place for new-enquiry, reply and status rules. Used by
 * POST /api/inquiries, /api/admin/enquiries/[id] (PATCH + POST), /api/agent/enquiries/[id] (PATCH),
 * /api/agent/enquiries/[id]/messages, /api/account/enquiries/[id]/messages and the
 * AI enquiry_create / enquiry_reply / enquiry_update tools.
 *
 *   status flow: NEW → IN_PROGRESS | RESOLVED, IN_PROGRESS → RESOLVED | NEW, RESOLVED → IN_PROGRESS
 *   an agent reply moves NEW → IN_PROGRESS; a customer reply reopens RESOLVED → IN_PROGRESS.
 * Agents act only on enquiries directed to them, customers only on their own; admins on any
 * (and only admins may reassign an enquiry to another approved agent).
 */
import { ServiceError } from "./service-utils";
import { db } from "@/lib/core/db";
import { notifyUser } from "@/lib/notifications/notify";
import { auditLog } from "@/lib/core/audit";
import { createAiChatLead } from "./leads";

export const ENQUIRY_STATUSES = ["NEW", "IN_PROGRESS", "RESOLVED"] as const;

/** Status flow (see the header); exported so the AI preflight refuses a move before an approval is queued. */
export const ENQUIRY_STATUS_FLOW: Readonly<Record<string, readonly string[]>> = {
  NEW: ["IN_PROGRESS", "RESOLVED"],
  IN_PROGRESS: ["RESOLVED", "NEW"],
  RESOLVED: ["IN_PROGRESS"],
};

/** A refused write; message is safe to show, status is the HTTP status the routes answer with. */
export class EnquiryError extends ServiceError {
  constructor(message: string, status = 400) { super(message, status, { component: "domain:enquiries" }); }
}

/** Who acts — recorded in the audit row ("ai_chat" when the AI assistant acted). */
export type EnquiryActor = { id: string; name: string; role: "ADMIN" | "AGENT" | "USER"; via?: "ai_chat" };
export type StaffActor = EnquiryActor & { role: "ADMIN" | "AGENT" };

const via = (actor: EnquiryActor) => (actor.via ? { via: actor.via } : {});
const preview = (text: string) => text.slice(0, 90) + (text.length > 90 ? "…" : "");
const actorMeta = (actor: StaffActor) => (actor.role === "ADMIN" ? { adminId: actor.id } : { agentId: actor.id });

function replyText(raw: unknown, label: "Reply" | "Message"): string {
  const text = typeof raw === "string" ? raw.trim() : "";
  if (text.length < 2 || text.length > 4000) throw new EnquiryError(`${label} must be 2-4000 characters.`);
  return text;
}

async function findInquiry(id: string) {
  const inquiry = await db.inquiry.findUnique({ where: { id }, select: { id: true, status: true, userId: true, agentId: true, name: true } });
  if (!inquiry) throw new EnquiryError("Enquiry not found.", 404);
  return inquiry;
}

async function addMessage(inquiryId: string, actor: EnquiryActor, authorRole: string, body: string) {
  return db.inquiryMessage.create({
    data: { inquiryId, authorId: actor.id, authorRole, authorName: actor.name, body },
    select: { id: true, createdAt: true },
  });
}

// ---------------------------------------------------------------- new enquiries (POST /api/inquiries)

export const ENQUIRY_TYPES = ["GENERAL", "VIEWING", "REPORT", "AGENT_CONTACT"] as const;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const NAME_MIN = 2;
const NAME_MAX = 120;
const MESSAGE_MIN = 10;
const MESSAGE_MAX = 5000;
const PHONE_MAX = 40;
const DUPLICATE_WINDOW_MS = 60_000;

export type EnquiryRequest = { type?: unknown; name?: unknown; email?: unknown; phone?: unknown; message?: unknown; propertyId?: unknown; agentId?: unknown };
/** The signed-in account sending the form (null for guests); via "ai_chat" when the assistant sent it. */
export type EnquirySender = { id: string; email: string; via?: "ai_chat" } | null;

const field = (v: unknown) => (typeof v === "string" ? v.trim() : "");

/**
 * POST /api/inquiries rules, checked without writing (the AI preflight uses it too): name, email,
 * message (10-5000) and phone (max 40) checks, an existing listing when one is named (the enquiry
 * goes to its agent), not about the sender's own listing, and no identical email + message within
 * the same minute. A signed-in sender's own email links the enquiry to their account; another email
 * links to the account that owns it; guests stay unlinked. Returns the values submitEnquiry stores.
 */
export async function checkEnquiry(body: EnquiryRequest, sender: EnquirySender) {
  const type = (ENQUIRY_TYPES as readonly string[]).includes(field(body.type)) ? field(body.type) : "GENERAL";
  const name = field(body.name);
  if (name.length < NAME_MIN || name.length > NAME_MAX) throw new EnquiryError(`Name must be between ${NAME_MIN} and ${NAME_MAX} characters.`);
  const email = field(body.email).toLowerCase();
  if (!EMAIL_RE.test(email)) throw new EnquiryError("Please provide a valid email address.");
  const message = field(body.message);
  if (message.length < MESSAGE_MIN || message.length > MESSAGE_MAX) throw new EnquiryError(`Message must be between ${MESSAGE_MIN} and ${MESSAGE_MAX} characters.`);
  const phone = field(body.phone) || null;
  if (phone && phone.length > PHONE_MAX) throw new EnquiryError("Phone number is too long.");

  let property: { id: string; title: string; slug: string; agentId: string | null } | null = null;
  if (body.propertyId && typeof body.propertyId === "string") {
    const { PUBLIC_PROPERTY_STATUSES } = await import("./public-property");
    property = await db.property.findUnique({
      where: { id: body.propertyId, status: { in: [...PUBLIC_PROPERTY_STATUSES] } },
      select: { id: true, title: true, slug: true, agentId: true },
    });
    if (!property) throw new EnquiryError("Referenced property was not found.");
  }

  // Reports go to platform admins only — never to the agent being reported.
  let routeAgentId: string | null = null;
  if (type !== "REPORT") {
    const explicitAgentId = field(body.agentId) || null;
    routeAgentId = explicitAgentId ?? property?.agentId ?? null;
    if (routeAgentId) {
      const agent = await db.user.findUnique({
        where: { id: routeAgentId },
        select: { id: true, role: true, status: true, agentStatus: true, licenseVerificationStatus: true, licenseVerificationExpiresAt: true },
      });
      const { isLicenseVerificationActive } = await import("@/lib/auth/permissions");
      if (!agent || agent.role !== "AGENT" || agent.status !== "ACTIVE" || agent.agentStatus !== "APPROVED") {
        throw new EnquiryError("This agent is not currently accepting enquiries. Please contact the PropertyZentra team instead.", 409);
      }
      if (!isLicenseVerificationActive(agent)) {
        throw new EnquiryError("This agent's LPEPH verification is not active, so enquiries are paused. Please contact the PropertyZentra team instead.", 409);
      }
    }
  }

  const duplicate = await db.inquiry.findFirst({ where: { email, message, createdAt: { gte: new Date(Date.now() - DUPLICATE_WINDOW_MS) } }, select: { id: true } });
  if (duplicate) throw new EnquiryError("This message was just received. Please wait a minute before submitting it again.", 429);

  let userId: string | null = null;
  if (sender && sender.email === email) {
    userId = sender.id;
  } else if (sender) {
    // signed-in users submitting on behalf of another email are linked to that email's account, if any
    const owner = await db.user.findUnique({ where: { email }, select: { id: true } });
    userId = owner?.id ?? null;
  }
  if (userId && type !== "REPORT" && routeAgentId === userId) throw new EnquiryError("You cannot send an enquiry about your own listing.");
  return { type, name, email, phone, message, property, agentId: routeAgentId, userId };
}

/**
 * POST /api/inquiries: the checks of checkEnquiry, then the enquiry is stored with the message as
 * the first entry of its thread, routed to the listing's agent (who is notified) when it names one.
 */
export async function submitEnquiry(body: EnquiryRequest, sender: EnquirySender) {
  const { type, name, email, phone, message, property, agentId, userId } = await checkEnquiry(body, sender);
  const propertyId = property?.id ?? null;
  const inquiry = await db.inquiry.create({
    data: {
      type, name, email, phone, message, propertyId, agentId, userId,
      messages: { create: { authorId: userId, authorRole: userId ? "USER" : "GUEST", authorName: name, body: message } },
    },
    select: { id: true },
  });
  if (type === "REPORT" && agentId) {
    // Reports are never routed to an agent; admins own the moderation queue.
    await auditLog({ source: "api", action: "inquiry_create", message: "Report submitted for admin review", meta: { inquiryId: inquiry.id, type, propertyId, agentId: null, hasAccount: Boolean(userId) } });
  }
  if (agentId) await notifyUser(agentId, "New enquiry received", `${name}: ${preview(message)}`, "/agent/enquiries", "ENQUIRY");
  await auditLog({
    source: "api",
    action: "inquiry_create",
    message: `New ${type} inquiry${propertyId ? " on a listing" : ""}${agentId ? " routed to agent" : ""}`,
    meta: { inquiryId: inquiry.id, type, propertyId, agentId, hasAccount: Boolean(userId), ...(sender?.via ? { by: sender.id, via: sender.via } : {}) },
  });
  // sent through the AI chat: the listing's agent also gets it as a lead (attribution, G18)
  if (sender?.via === "ai_chat" && agentId && property) {
    await createAiChatLead({ agentId, name, email, phone, interest: property.title, notes: `From the AI chat: enquiry about "${property.title}": ${message.slice(0, 1500)}` });
  }
  return { id: inquiry.id, type, propertyTitle: property?.title ?? null, agentNotified: Boolean(agentId), linkedAccount: Boolean(userId) };
}

// ---------------------------------------------------------------- replies and status

/**
 * Staff reply — POST /api/admin/enquiries/[id] (admin: any enquiry, notifies customer + agent)
 * and POST /api/agent/enquiries/[id]/messages (agent: own enquiry, NEW → IN_PROGRESS, notifies customer).
 */
export async function staffReply(id: string, raw: unknown, actor: StaffActor) {
  const text = replyText(raw, "Reply");
  const inquiry = await findInquiry(id);
  if (actor.role === "AGENT" && inquiry.agentId !== actor.id) throw new EnquiryError("You can only reply to enquiries directed to you.", 403);

  const message = await addMessage(id, actor, actor.role, text);
  let status = inquiry.status;
  if (actor.role === "AGENT") {
    // lead pipeline: a reply marks the enquiry as in progress
    status = inquiry.status === "NEW" ? "IN_PROGRESS" : inquiry.status;
    await db.inquiry.update({ where: { id }, data: { status } });
    if (inquiry.userId) await notifyUser(inquiry.userId, "Reply to your enquiry", `${actor.name} replied: ${preview(text)}`, "/account/enquiries", "ENQUIRY");
  } else {
    if (inquiry.userId) await notifyUser(inquiry.userId, "Reply from the PropertyZentra team", preview(text), "/account/enquiries", "ENQUIRY");
    if (inquiry.agentId) await notifyUser(inquiry.agentId, "Platform note on an enquiry", preview(text), "/agent/enquiries", "ENQUIRY");
  }
  await auditLog({
    source: actor.role === "ADMIN" ? "admin" : "agent",
    action: "enquiry_reply",
    message: `${actor.role === "ADMIN" ? "Admin" : "Agent"} replied on enquiry ${id}`,
    meta: { ...actorMeta(actor), inquiryId: id, ...via(actor) },
  });
  return { ...message, name: inquiry.name, status };
}

/** Customer reply — POST /api/account/enquiries/[id]/messages: own enquiry only, reopens RESOLVED, notifies the agent. */
export async function customerReply(id: string, raw: unknown, actor: EnquiryActor) {
  const text = replyText(raw, "Message");
  const inquiry = await findInquiry(id);
  if (inquiry.userId !== actor.id) throw new EnquiryError("You can only reply to your own enquiries.", 403);

  const message = await addMessage(id, actor, actor.role === "ADMIN" ? "ADMIN" : "USER", text);
  const status = inquiry.status === "RESOLVED" ? "IN_PROGRESS" : inquiry.status;
  await db.inquiry.update({ where: { id }, data: { status } });
  if (inquiry.agentId) await notifyUser(inquiry.agentId, "Customer reply on an enquiry", `${actor.name}: ${preview(text)}`, "/agent/enquiries", "ENQUIRY");
  return { ...message, name: inquiry.name, status };
}

/**
 * Status change — PATCH /api/admin/enquiries/[id] (any enquiry, notifies the customer) and
 * PATCH /api/agent/enquiries/[id] (own enquiry). `status` undefined = leave as is (routes always
 * pass it). `assignTo` (admins only) hands the enquiry to another active, approved agent.
 */
export async function updateEnquiry(id: string, input: { status?: string; assignTo?: string }, actor: StaffActor) {
  const { status, assignTo } = input;
  if (status === undefined && !assignTo) throw new EnquiryError("Nothing to update — pass a status and/or an agent to assign.");
  const inquiry = await findInquiry(id);
  if (actor.role === "AGENT" && inquiry.agentId !== actor.id) throw new EnquiryError("You can only manage enquiries directed to you.", 403);
  if (assignTo && actor.role !== "ADMIN") throw new EnquiryError("Agents cannot reassign enquiries — ask an admin.", 403);
  if (status !== undefined && !ENQUIRY_STATUS_FLOW[inquiry.status]?.includes(status)) throw new EnquiryError(`Cannot change status from ${inquiry.status} to ${status}.`);

  let assignee: { id: string; name: string; email: string } | null = null;
  if (assignTo) {
    const agent = await db.user.findUnique({ where: { id: assignTo }, select: { id: true, name: true, email: true, role: true, status: true, agentStatus: true } });
    if (!agent) throw new EnquiryError("Agent not found.", 404);
    if (agent.role !== "AGENT" || agent.agentStatus !== "APPROVED" || agent.status !== "ACTIVE") throw new EnquiryError(`${agent.name} is not an active, approved agent.`);
    if (agent.id === inquiry.agentId && status === undefined) throw new EnquiryError(`The enquiry is already assigned to ${agent.name}.`);
    if (agent.id !== inquiry.agentId) assignee = agent;
  }

  await db.inquiry.update({ where: { id }, data: { ...(status !== undefined ? { status } : {}), ...(assignee ? { agentId: assignee.id } : {}) } });

  if (status !== undefined) {
    if (actor.role === "ADMIN" && inquiry.userId) {
      await notifyUser(inquiry.userId, `Enquiry ${status === "RESOLVED" ? "resolved" : "updated"}`, "The status of your enquiry was updated by the platform team.", "/account/enquiries", "ENQUIRY");
    }
    await auditLog({
      source: actor.role === "ADMIN" ? "admin" : "agent",
      action: "enquiry_status",
      message: `Enquiry ${id} moved to ${status}`,
      meta: { ...actorMeta(actor), inquiryId: id, status, ...via(actor) },
    });
  }
  if (assignee) {
    await notifyUser(assignee.id, "New enquiry assigned to you", `${inquiry.name}'s enquiry was assigned to you by the platform team.`, "/agent/enquiries", "ENQUIRY");
    await auditLog({
      source: "admin",
      action: "enquiry_assign",
      message: `Enquiry ${id} reassigned to ${assignee.email}`,
      meta: { adminId: actor.id, by: actor.name, inquiryId: id, from: inquiry.agentId, to: assignee.id, ...via(actor) },
    });
  }
  return { name: inquiry.name, from: inquiry.status, status: status ?? inquiry.status, assignee };
}
