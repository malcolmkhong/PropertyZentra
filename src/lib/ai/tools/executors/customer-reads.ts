/**
 * Customer reads — enquiries (list + full conversation), viewing requests, leads and the
 * signed-in user's notifications. Scoped like the screens: admins see everything, agents
 * the records directed to them, members their own. Rows carry their ids for follow-ups.
 */
import { db } from "@/lib/core/db";
import type { Prisma } from "@prisma/client";
import { ENQUIRY_STATUSES } from "@/lib/services/enquiries";
import { APPOINTMENT_STATUSES } from "@/lib/services/appointments";
import { LEAD_STATUSES, LEAD_STATUS_WORDS, leadSourceLabel, leadStatusLabel } from "@/lib/services/leads";
import { parseChoice } from "@/lib/services/service-utils";
import { argFlag, argText, codeLabel, countText, limitArg, rejectUnknownArgs, whenText } from "./shared";
import type { ExecutorMap, ToolContext } from "./types";

const ENQUIRY_LINK = { ADMIN: "/admin/enquiries", AGENT: "/agent/enquiries", USER: "/account/enquiries" } as const;
const VIEWING_LINK = { ADMIN: "/admin/enquiries", AGENT: "/agent/appointments", USER: "/account/viewings" } as const;

/** Records the caller may see: all (admin), directed to them (agent), their own (member). */
function ownScope(ctx: ToolContext): { agentId?: string; userId?: string } {
  return ctx.role === "ADMIN" ? {} : ctx.role === "AGENT" ? { agentId: ctx.userId } : { userId: ctx.userId };
}

/** A reply by the listing's agent or the PropertyZentra team (the customer's own messages do not count). */
const STAFF_MESSAGE: Prisma.InquiryMessageWhereInput = { authorRole: { in: ["AGENT", "ADMIN"] } };
/** Unanswered: still open (New or In progress) and no agent / staff reply in the thread yet. */
const UNANSWERED_WHERE: Prisma.InquiryWhereInput = { status: { in: ["NEW", "IN_PROGRESS"] }, messages: { none: STAFF_MESSAGE } };
const UNANSWERED_DEFINITION = "open — New or In progress — with no reply from an agent or the PropertyZentra team yet";
const UNANSWERED_WORDS = ["UNANSWERED", "UNREPLIED", "NO_REPLY", "NOT_REPLIED", "NOT_ANSWERED", "AWAITING_REPLY", "WAITING"];

const clip = (text: string, max: number) => (text.length > max ? `${text.slice(0, max - 1)}…` : text);

/**
 * The rows as the UI shows them (`data`, never sent to the model; the GenUI record-list block reads
 * it): ids for row actions, raw status / type codes, the time as the screens show it (`when`) and as
 * ISO (`at`). Contact details stay out; the same role scoping as the summary applies.
 */
type RecordsData = { kind: "records"; recordType: "viewing" | "enquiry" | "lead" | "approval"; total: number; rows: Record<string, unknown>[] };
export function recordsData(recordType: RecordsData["recordType"], total: number, rows: Record<string, unknown>[]): RecordsData {
  return { kind: "records", recordType, total, rows };
}

export const customerReadExecutors: ExecutorMap = {
  async enquiries_list(args, ctx) {
    rejectUnknownArgs(args, ["status", "unanswered", "limit"]);
    // "unanswered" is a filter of its own, also when the model passes it as a status word
    const statusWord = typeof args.status === "string" ? args.status.trim().toUpperCase().replace(/[\s-]+/g, "_") : "";
    const asStatus = UNANSWERED_WORDS.includes(statusWord);
    const unanswered = asStatus || argFlag(args, "unanswered") === true;
    const status = asStatus ? null : parseChoice(args.status, ENQUIRY_STATUSES, "enquiry status", { OPEN: "NEW", PROGRESS: "IN_PROGRESS", CLOSED: "RESOLVED" });
    if (unanswered && status === "RESOLVED") throw new Error("A resolved enquiry is not unanswered — pass unanswered alone, or with status NEW or IN_PROGRESS.");
    const where: Prisma.InquiryWhereInput = { ...ownScope(ctx), ...(status ? { status } : {}), ...(unanswered ? UNANSWERED_WHERE : {}) };
    const [total, unansweredTotal, items] = await Promise.all([
      db.inquiry.count({ where }),
      db.inquiry.count({ where: { ...ownScope(ctx), ...UNANSWERED_WHERE } }),
      db.inquiry.findMany({
        where, orderBy: { createdAt: "desc" }, take: limitArg(args, 10, 30),
        select: {
          id: true, name: true, email: true, phone: true, type: true, status: true, message: true, createdAt: true,
          property: { select: { title: true, slug: true } }, agent: { select: { name: true } },
          messages: { orderBy: { createdAt: "desc" }, take: 1, select: { authorName: true, authorRole: true, createdAt: true } },
          _count: { select: { messages: { where: STAFF_MESSAGE } } },
        },
      }),
    ]);
    const lines = items.map((i, n) => {
      const last = i.messages[0];
      const staffReplies = i._count.messages;
      return `${n + 1}. ${codeLabel(i.type)} enquiry from ${i.name}${ctx.role === "USER" ? "" : ` <${i.email}>${i.phone ? `, ${i.phone}` : ""}`} [${codeLabel(i.status)}] on ${i.property ? `"${i.property.title}" (/property/${i.property.slug})` : "no listing"}${ctx.role !== "AGENT" ? `, agent ${i.agent?.name ?? "unassigned"}` : ""}, received ${whenText(i.createdAt)}: "${clip(i.message, 120)}" — ${staffReplies ? `${staffReplies} staff repl${staffReplies === 1 ? "y" : "ies"}` : "no staff reply yet"}${last ? `, latest message by ${last.authorName} (${codeLabel(last.authorRole)}) ${whenText(last.createdAt)}` : ""} · id ${i.id}`;
    });
    const filter = [status ? `with status ${codeLabel(status)}` : "", unanswered ? `unanswered (${UNANSWERED_DEFINITION})` : ""].filter(Boolean).join(", ");
    return {
      summary: [
        `Unanswered (${UNANSWERED_DEFINITION}): ${unansweredTotal}.`,
        items.length ? `Enquiries${filter ? ` ${filter}` : ""}, newest first: ${countText(items.length, total, "enquiry(ies)")}. Read a full conversation with "Read enquiry conversation".\n${lines.join("\n")}` : `No enquiries${filter ? ` ${filter}` : ""}.`,
      ].join("\n"),
      table: { columns: ["Type", "From", "Status", "Listing", "Staff replies"], rows: items.map((i) => [codeLabel(i.type), i.name, codeLabel(i.status), i.property?.title ?? "—", i._count.messages]) },
      data: recordsData("enquiry", total, items.map((i) => {
        const last = i.messages[0];
        return {
          id: i.id, title: i.property?.title ?? null, slug: i.property?.slug ?? null, status: i.status, type: i.type, person: i.name,
          when: whenText(i.createdAt), at: i.createdAt.toISOString(), message: clip(i.message, 120), replies: i._count.messages,
          lastBy: last?.authorName ?? null, lastRole: last?.authorRole ?? null, lastWhen: last ? whenText(last.createdAt) : null,
          ...(ctx.role !== "AGENT" ? { agent: i.agent?.name ?? null } : {}),
        };
      })),
      link: ENQUIRY_LINK[ctx.role],
    };
  },

  async enquiry_thread_read(args, ctx) {
    rejectUnknownArgs(args, ["id", "inquiryId"]);
    const id = argText(args, "id") ?? argText(args, "inquiryId");
    if (!id) throw new Error("id (enquiry id from the enquiry list) is required");
    const inquiry = await db.inquiry.findFirst({
      where: { id, ...ownScope(ctx) },
      select: {
        id: true, name: true, email: true, phone: true, type: true, status: true, message: true, createdAt: true,
        property: { select: { title: true, slug: true } }, agent: { select: { name: true } },
        messages: { orderBy: { createdAt: "asc" }, select: { authorName: true, authorRole: true, body: true, createdAt: true } },
      },
    });
    // same answer for "missing" and "not yours", like the screens' 404
    if (!inquiry) throw new Error(`Enquiry "${id}" not found among the enquiries you can see`);
    const shown = inquiry.messages.slice(-30);
    return {
      summary: [
        `Enquiry ${inquiry.id} (${codeLabel(inquiry.type)}, status ${codeLabel(inquiry.status)}) from ${inquiry.name}${ctx.role === "USER" ? "" : ` <${inquiry.email}>${inquiry.phone ? `, ${inquiry.phone}` : ""}`} about ${inquiry.property ? `"${inquiry.property.title}" (/property/${inquiry.property.slug})` : "no specific listing"}, agent ${inquiry.agent?.name ?? "unassigned"}.`,
        `Original message (${whenText(inquiry.createdAt)}): "${clip(inquiry.message, 1500)}"`,
        inquiry.messages.length === 0 ? "No replies yet." : `${countText(shown.length, inquiry.messages.length, "reply(ies)")}, oldest first:`,
        ...shown.map((m, i) => `${i + 1}. ${m.authorName} (${codeLabel(m.authorRole)}), ${whenText(m.createdAt)}: "${clip(m.body, 800)}"`),
      ].join("\n"),
      link: ENQUIRY_LINK[ctx.role],
    };
  },

  async appointments_list(args, ctx) {
    rejectUnknownArgs(args, ["status", "limit"]);
    const status = parseChoice(args.status, APPOINTMENT_STATUSES, "viewing status", { PENDING: "REQUESTED", CONFIRMED: "SCHEDULED", CANCELED: "CANCELLED" });
    const where: Prisma.AppointmentWhereInput = { ...ownScope(ctx), ...(status ? { status } : {}) };
    const [total, items] = await Promise.all([
      db.appointment.count({ where }),
      db.appointment.findMany({ where, orderBy: { preferredAt: "desc" }, take: limitArg(args, 10, 30), select: { id: true, name: true, email: true, phone: true, preferredAt: true, status: true, note: true, responseNote: true, property: { select: { title: true, slug: true } } } }),
    ]);
    const describe = (a: (typeof items)[number]) => {
      const title = a.property?.title ?? "Listing unavailable";
      const slug = a.property?.slug;
      const person = a.name ?? a.email ?? "Requester";
      return {
        title,
        person,
        label: slug ? `"${title}" (/property/${slug})` : `"${title}"`,
        email: a.email ? ` <${a.email}>` : "",
        phone: a.phone ? `, ${a.phone}` : "",
      };
    };
    return {
      summary: items.length
        ? `Viewing requests${status ? ` with status ${codeLabel(status)}` : ""}, latest slot first: ${countText(items.length, total, "request(s)")}.\n${items.map((a, i) => {
          const d = describe(a);
          return `${i + 1}. ${d.label} — ${d.person}${ctx.role === "USER" ? "" : `${d.email}${d.phone}`}, ${whenText(a.preferredAt)}, ${codeLabel(a.status)}${a.note ? `, note "${clip(a.note, 80)}"` : ""}${a.responseNote ? `, reply "${clip(a.responseNote, 80)}"` : ""} · id ${a.id}`;
        }).join("\n")}`
        : `No viewing requests${status ? ` with status ${codeLabel(status)}` : ""}.`,
      table: { columns: ["Listing", "Requester", "Preferred at", "Status"], rows: items.map((a) => [describe(a).title, describe(a).person, whenText(a.preferredAt), codeLabel(a.status)]) },
      data: recordsData("viewing", total, items.map((a) => {
        const d = describe(a);
        return {
          id: a.id, title: d.title, slug: a.property?.slug ?? null, status: a.status, person: d.person, when: whenText(a.preferredAt), at: a.preferredAt.toISOString(),
          note: a.note ? clip(a.note, 80) : null, reply: a.responseNote ? clip(a.responseNote, 80) : null,
        };
      })),
      link: VIEWING_LINK[ctx.role],
    };
  },

  async leads_list(args, ctx) {
    if (ctx.role === "USER") throw new Error("Leads are only available to agents");
    rejectUnknownArgs(args, ["status", "query", "limit"]);
    const status = parseChoice(args.status, LEAD_STATUSES, "lead status", LEAD_STATUS_WORDS);
    const query = argText(args, "query");
    const where: Prisma.LeadWhereInput = {
      ...(ctx.role === "AGENT" ? { agentId: ctx.userId } : {}),
      ...(status ? { status } : {}),
      ...(query ? { OR: [{ name: { contains: query } }, { email: { contains: query } }, { phone: { contains: query } }] } : {}),
    };
    const [total, items] = await Promise.all([
      db.lead.count({ where }),
      db.lead.findMany({ where, orderBy: { updatedAt: "desc" }, take: limitArg(args, 10, 30), select: { id: true, name: true, phone: true, email: true, status: true, source: true, interest: true, notes: true, updatedAt: true, agent: { select: { name: true } } } }),
    ]);
    return {
      summary: items.length
        ? `Leads${status ? ` with status ${leadStatusLabel(status)}` : ""}${query ? ` matching "${query}"` : ""}, last updated first: ${countText(items.length, total, "lead(s)")}.\n${items.map((l, i) => `${i + 1}. ${l.name} [${leadStatusLabel(l.status)}] — phone ${l.phone ?? "—"}, email ${l.email ?? "—"}, source ${leadSourceLabel(l.source)}${l.interest ? `, interest "${clip(l.interest, 80)}"` : ""}${l.notes ? `, notes "${clip(l.notes, 80)}"` : ""}${ctx.role === "ADMIN" ? `, agent ${l.agent.name}` : ""}, updated ${whenText(l.updatedAt)} · id ${l.id}`).join("\n")}`
        : "No leads match.",
      table: { columns: ["Name", "Phone", "Status", "Source", "Interest"], rows: items.map((l) => [l.name, l.phone ?? "—", leadStatusLabel(l.status), leadSourceLabel(l.source), l.interest ?? "—"]) },
      data: recordsData("lead", total, items.map((l) => ({
        id: l.id, title: l.name, status: l.status, source: l.source, phone: l.phone, interest: l.interest ? clip(l.interest, 80) : null,
        when: whenText(l.updatedAt), at: l.updatedAt.toISOString(), ...(ctx.role === "ADMIN" ? { agent: l.agent.name } : {}),
      }))),
      link: ctx.role === "AGENT" ? "/agent/leads" : undefined,
    };
  },

  // ---- own notifications (mirrors /api/notifications + PATCH /api/notifications/[id]) ----
  async notifications_read(args, ctx) {
    const [items, unreadCount] = await Promise.all([
      db.notification.findMany({
        where: { userId: ctx.userId },
        orderBy: [{ read: "asc" }, { createdAt: "desc" }],
        take: 10,
        select: { id: true, type: true, title: true, body: true, link: true, read: true, createdAt: true },
      }),
      db.notification.count({ where: { userId: ctx.userId, read: false } }),
    ]);
    let marked = 0;
    if (args.markRead === true && !ctx.dryRun) {
      const ids = items.filter((n) => !n.read).map((n) => n.id);
      if (ids.length) marked = (await db.notification.updateMany({ where: { id: { in: ids }, userId: ctx.userId, read: false }, data: { read: true, readAt: new Date() } })).count;
    }
    return {
      summary: items.length
        ? `${unreadCount} unread notification(s). Latest (unread first): ${items.map((n) => `${n.read ? "" : "[new] "}${n.title}${n.body ? ` — ${clip(n.body, 80)}` : ""} (${whenText(n.createdAt)})`).join("; ")}.${marked ? ` Marked ${marked} as read.` : ""}`
        : "You have no notifications.",
      table: items.length ? { columns: ["Title", "Type", "Status", "When"], rows: items.map((n) => [n.title, codeLabel(n.type), n.read ? "read" : "unread", whenText(n.createdAt)]) } : undefined,
      link: ctx.role === "AGENT" ? "/agent/notifications" : ctx.role === "ADMIN" ? "/admin" : "/account/notifications",
    };
  },
};
