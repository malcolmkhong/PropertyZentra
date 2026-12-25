/**
 * Lead writes — the single place for the create / update rules of an agent's leads.
 * Used by /api/agent/leads(/[id]) and the AI lead_write tool, so a lead is validated
 * the same way whoever writes it.
 *
 * A lead always belongs to one approved agent (agentId). Agents write only their own
 * leads; an admin (AI assistant) may update any lead and creates one for a named agent.
 * Source / status accept the stored code or an everyday spelling ("walk in") and are
 * rejected with the list of valid codes otherwise.
 */
import { ServiceError } from "./service-utils";
import { db } from "@/lib/core/db";
import { auditLog } from "@/lib/core/audit";
import { invalidChoiceMessage, matchChoice } from "@/lib/property/server/listing-fields";
import { AI_CHAT_LEAD_SOURCE, LEAD_SOURCES, LEAD_STATUSES, LEAD_STATUS_WORDS } from "./lead-status";

/** Status / source codes and their labels live in the DB-free ./lead-status (client screens use them too). */
export { AI_CHAT_LEAD_SOURCE, LEAD_SOURCES, LEAD_SOURCE_LABELS, LEAD_STATUSES, LEAD_STATUS_LABELS, LEAD_STATUS_WORDS, leadSourceLabel, leadStatusLabel } from "./lead-status";

/** A refused write; message is safe to show, status is the HTTP status the routes answer with. */
export class LeadError extends ServiceError {
  constructor(message: string, status = 400) { super(message, status, { component: "domain:enquiries" }); }
}

/** Who writes — recorded in the audit row ("ai_chat" when the AI assistant acted). */
export type LeadActor = { id: string; email: string; role: "AGENT" | "ADMIN"; via?: "ai_chat" };

type Body = Record<string, unknown>;
type LeadData = { name?: string; email?: string | null; phone?: string | null; source?: string; status?: string; interest?: string | null; notes?: string | null };

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PHONE_RE = /^[+\d][\d\s\-()]{5,}$/;

/** Trimmed text cut to max; null for empty / non-text (clears an optional field). */
function clean(v: unknown, max: number): string | null {
  if (typeof v !== "string" && typeof v !== "number") return null;
  const text = String(v).trim();
  return text ? text.slice(0, max) : null;
}

function choice(raw: unknown, allowed: readonly string[], label: string, fallback: string | null, synonyms: Record<string, string> = {}): string {
  const empty = raw === null || raw === undefined || String(raw).trim() === "";
  const hit = empty ? fallback : matchChoice(raw, allowed, synonyms);
  if (!hit) throw new LeadError(invalidChoiceMessage(label, raw, allowed));
  return hit;
}

/** Validated lead fields: every field when creating, only the keys present in body when updating. */
function readFields(body: Body, creating: boolean): LeadData {
  const present = (k: string) => creating || (k in body && body[k] !== undefined);
  const data: LeadData = {};
  if (present("name")) {
    const name = clean(body.name, 80);
    if (!name) throw new LeadError("Name is required.");
    data.name = name;
  }
  if (present("email")) {
    const email = clean(body.email, 120);
    if (email && !EMAIL_RE.test(email)) throw new LeadError("Please enter a valid email address.");
    data.email = email;
  }
  if (present("phone")) {
    const phone = clean(body.phone, 30);
    if (phone && !PHONE_RE.test(phone)) throw new LeadError("Please enter a valid phone number.");
    data.phone = phone;
  }
  if (present("source")) data.source = choice(body.source, LEAD_SOURCES, "lead source", creating ? "MANUAL" : null);
  if (present("status")) data.status = choice(body.status, LEAD_STATUSES, "lead status", creating ? "NEW" : null, LEAD_STATUS_WORDS);
  if (present("interest")) data.interest = clean(body.interest, 200);
  if (present("notes")) data.notes = clean(body.notes, 2000);
  return data;
}

const via = (actor: LeadActor) => (actor.via ? { via: actor.via } : {});
const who = (actor: LeadActor) => `${actor.role === "ADMIN" ? "Admin" : "Agent"} ${actor.email}`;
const auditSource = (actor: LeadActor) => (actor.role === "ADMIN" ? "admin" : "agent") as "admin" | "agent";
const adminMeta = (actor: LeadActor) => (actor.role === "ADMIN" ? { adminId: actor.id } : {});

/** POST /api/agent/leads rules. agentId owns the lead and must be an active, approved agent. */
export async function createLead(agentId: string, body: Body, actor: LeadActor) {
  if (actor.role === "AGENT" && agentId !== actor.id) throw new LeadError("You can only create leads for yourself.", 403);
  const agent = await db.user.findUnique({ where: { id: agentId }, select: { email: true, role: true, status: true, agentStatus: true } });
  if (!agent || agent.role !== "AGENT" || agent.status !== "ACTIVE" || agent.agentStatus !== "APPROVED") {
    throw new LeadError("A lead must belong to an active, approved agent.");
  }
  const data = readFields(body, true);
  const lead = await db.lead.create({
    data: { agentId, name: data.name!, email: data.email, phone: data.phone, source: data.source!, status: data.status!, interest: data.interest, notes: data.notes },
  });
  await auditLog({
    source: auditSource(actor),
    action: "lead.create",
    message: `${who(actor)} created lead "${lead.name}"${agentId !== actor.id ? ` for agent ${agent.email}` : ""}`,
    meta: { leadId: lead.id, agentId, ...adminMeta(actor), ...via(actor) },
  });
  return lead;
}

/**
 * A lead for the listing's agent from an enquiry or viewing request sent through the AI chat
 * (source AI_CHAT, status NEW) — unless that agent already has a lead with this email, the email is
 * the agent's own, or the agent is not an active, approved agent. The agent works it like any lead; CONVERTED counts as a deal from AI chat.
 * Never throws: the enquiry / viewing it comes from is already saved.
 */
export async function createAiChatLead(input: { agentId: string; name: string; email: string; phone: string | null; interest: string; notes: string }): Promise<{ id: string } | null> {
  try {
    const email = input.email.trim().toLowerCase();
    const agent = await db.user.findUnique({ where: { id: input.agentId }, select: { email: true, role: true, status: true, agentStatus: true } });
    if (!agent || agent.role !== "AGENT" || agent.status !== "ACTIVE" || agent.agentStatus !== "APPROVED") return null;
    if (agent.email.toLowerCase() === email) return null; // an agent booking under their own name is not a lead
    // SQLite equality is case-sensitive: compare the agent's leads with a similar email in lower case
    const similar = await db.lead.findMany({ where: { agentId: input.agentId, email: { contains: email } }, select: { email: true } });
    if (similar.some((lead) => lead.email?.trim().toLowerCase() === email)) return null;
    const lead = await db.lead.create({
      data: {
        agentId: input.agentId, name: input.name.slice(0, 80), email, phone: input.phone?.slice(0, 30) ?? null,
        source: AI_CHAT_LEAD_SOURCE, status: "NEW", interest: input.interest.slice(0, 200), notes: input.notes.slice(0, 2000),
      },
      select: { id: true },
    });
    await auditLog({ source: "ai_chat", action: "lead.create", message: `Lead "${input.name}" created from the AI chat for the listing's agent`, meta: { leadId: lead.id, agentId: input.agentId, via: "ai_chat" } });
    return lead;
  } catch {
    return null;
  }
}

/** Admin dashboard (G18): leads the AI chat brought in, and how many of them became a closed deal. */
export async function aiChatLeadCounts(): Promise<{ leadsFromAiChat: number; dealsFromAiChat: number }> {
  const [leadsFromAiChat, dealsFromAiChat] = await Promise.all([
    db.lead.count({ where: { source: AI_CHAT_LEAD_SOURCE } }),
    db.lead.count({ where: { source: AI_CHAT_LEAD_SOURCE, status: "CONVERTED" } }),
  ]);
  return { leadsFromAiChat, dealsFromAiChat };
}

/** PATCH /api/agent/leads/[id] rules: only keys present in body change; agents only their own leads. */
export async function updateLead(id: string, body: Body, actor: LeadActor) {
  const lead = await db.lead.findUnique({ where: { id } });
  if (!lead) throw new LeadError("Lead not found.", 404);
  if (actor.role === "AGENT" && lead.agentId !== actor.id) throw new LeadError("You can only access your own leads.", 403);
  // a form that sends the whole lead back keeps the platform-set AI chat source as it is
  const unchangedAiSource = lead.source === AI_CHAT_LEAD_SOURCE && body.source === AI_CHAT_LEAD_SOURCE;
  const data = readFields(unchangedAiSource ? { ...body, source: undefined } : body, false);
  if (Object.keys(data).length === 0) throw new LeadError("Nothing to update.");

  const updated = await db.lead.update({ where: { id }, data });
  if (data.status && data.status !== lead.status) {
    await auditLog({
      source: auditSource(actor),
      action: "lead.status",
      message: `${who(actor)} moved lead "${updated.name}" ${lead.status} → ${updated.status}`,
      meta: { leadId: id, agentId: lead.agentId, from: lead.status, to: updated.status, ...adminMeta(actor), ...via(actor) },
    });
  }
  return { lead: updated, previousStatus: lead.status };
}
