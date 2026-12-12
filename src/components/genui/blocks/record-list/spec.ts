/**
 * record-list (GENUI-DESIGN.md §3.3): the records a list tool returned — viewing requests
 * (appointments_list), enquiries (enquiries_list), leads (leads_list) and the approval queue
 * (approvals_list) — as rows with the screens' status badges. Props come only from the tools'
 * `records` data (executors/customer-reads.ts, automation-reads.ts): ids for row actions (phase 3),
 * status codes, times as the screens show them (Malaysia time). Row actions (cancel a viewing,
 * answer a viewing request, reply to an enquiry, change a lead's status) only PREPARE the change:
 * `propose` → gate → the usual confirmation card. Pure: zod only, no React, no DB.
 */
import { z } from "zod";
import { fillText, type ChatLanguage } from "@/lib/chat/chat-i18n";
import { enumCodeLabel } from "@/lib/core/format";
import { defineComponent, GENUI_LIMITS, type PresentInput, type PresentResult } from "@/lib/genui/types";
import { LEAD_STATUSES, leadSourceLabel, leadStatusLabel } from "@/lib/services/lead-status";

/** The list tools return at most 30 rows. */
const MAX_ROWS = 30;

export const RECORD_TYPES = ["viewing", "enquiry", "lead", "approval"] as const;
export type RecordType = (typeof RECORD_TYPES)[number];

const short = (max: number) => z.string().max(max).nullable().optional();

const recordRow = z.object({
  id: z.string().min(1),
  /** listing title (viewing, enquiry), lead name, approval title; null = an enquiry without a listing */
  title: z.string().max(200).nullable(),
  /** listing slug (viewing, enquiry) */
  slug: short(200),
  /** status code (SCHEDULED, IN_PROGRESS, …) — labelled and coloured by the view */
  status: z.string().min(1).max(40),
  /** enquiry / approval type code */
  type: short(40),
  /** requester / enquirer / approval requester */
  person: short(120),
  /** the record's time as the screens show it (Malaysia time) */
  when: z.string().max(60),
  at: z.string().max(40).optional(),
  message: short(200),
  replies: z.number().int().nonnegative().optional(),
  lastBy: short(120),
  lastRole: short(40),
  lastWhen: short(60),
  agent: short(120),
  note: short(120),
  reply: short(120),
  source: short(40),
  phone: short(40),
  interest: short(120),
  outcome: short(240),
});
export type RecordRow = z.infer<typeof recordRow>;

const recordListProps = z.object({
  recordType: z.enum(RECORD_TYPES),
  rows: z.array(recordRow).max(MAX_ROWS),
  /** every record of the query (the rows may be the first page) */
  total: z.number().int().nonnegative().optional(),
  /** the screen with every record ("/account/viewings") */
  link: z.string().optional(),
  title: z.string().max(GENUI_LIMITS.optionTitleMaxChars).optional(),
  /** skeleton while the tool runs */
  expected: z.number().int().positive().max(MAX_ROWS).optional(),
});
export type RecordListProps = z.infer<typeof recordListProps>;

const recordListOptions = z.strictObject({
  title: z.string().min(1).max(GENUI_LIMITS.optionTitleMaxChars).optional(),
});
export type RecordListOptions = z.infer<typeof recordListOptions>;

/** Rows whose change the user prepared: row id → approval id (the row then says "sent for review"); `submitted` = the last one (set by the server). */
const recordListState = z.object({ proposed: z.record(z.string().max(64), z.string().max(64)).optional(), submitted: z.string().max(64).optional() });
export type RecordListState = z.infer<typeof recordListState>;

/** Viewing statuses a member may still cancel, and the agent's answers to a new request. */
export const CANCELLABLE_VIEWING = ["REQUESTED", "SCHEDULED"];
export { LEAD_STATUSES };

/** A row's status as the screens write it; a lead's CONVERTED is "Deal closed" (src/lib/services/lead-status.ts). */
export function recordStatusLabel(recordType: RecordType, status: string): string {
  return recordType === "lead" ? leadStatusLabel(status) : enumCodeLabel(status);
}

const toolData = z.object({ kind: z.literal("records"), recordType: z.enum(RECORD_TYPES), total: z.number().int().nonnegative().optional(), rows: z.array(z.unknown()) });

function presentRecords(recordType: RecordType) {
  return (input: PresentInput, options: RecordListOptions): PresentResult<RecordListProps> => {
    const data = toolData.safeParse(input.result?.data);
    if (!data.success || data.data.recordType !== recordType) return null;
    const rows = data.data.rows.flatMap((raw) => {
      const parsed = recordRow.safeParse(raw);
      return parsed.success ? [parsed.data] : [];
    }).slice(0, MAX_ROWS);
    const props: RecordListProps = {
      recordType,
      rows,
      ...(data.data.total !== undefined ? { total: data.data.total } : {}),
      ...(input.result?.link ? { link: input.result.link } : {}),
      ...(options.title ? { title: options.title } : {}),
    };
    return { props, empty: rows.length === 0 };
  };
}

const expectedRows = (args: Record<string, unknown>) => {
  const limit = typeof args.limit === "number" && Number.isFinite(args.limit) ? Math.round(args.limit) : 10;
  return { expected: Math.min(MAX_ROWS, Math.max(1, limit)) };
};

type RecordText = {
  noun: string; count: string; countOfTotal: string; none: string; noListing: string; replies: string; latest: string; note: string;
  reply: string; agent: string; source: string; interest: string; outcome: string; by: string; openAll: string; showAll: string; showFewer: string; openConversation: string;
};

/** Chrome text per reader language; status / type words come from the shared enum labels (as the screens). */
export const RECORD_LIST_TEXT: Record<ChatLanguage, Record<RecordType, string> & RecordText> = {
  en: {
    viewing: "viewing request(s)", enquiry: "enquiry(ies)", lead: "lead(s)", approval: "approval request(s)",
    noun: "records", count: "{n} {noun}", countOfTotal: "{n} of {total} {noun}", none: "No {noun}.", noListing: "No specific listing",
    replies: "Staff replies: {n}", latest: "latest by {name}, {when}", note: "Note: {text}", reply: "Reply: {text}", agent: "Agent: {name}", source: "Source: {text}",
    interest: "Interest: {text}", outcome: "Outcome: {text}", by: "by {name}", openAll: "Open the full list", showAll: "Show all {n}", showFewer: "Show fewer", openConversation: "Conversation",
  },
  zh: {
    viewing: "个看房请求", enquiry: "条咨询", lead: "个潜在客户", approval: "个审批请求",
    noun: "条记录", count: "{n} {noun}", countOfTotal: "共 {total} {noun}，显示 {n}", none: "没有{noun}。", noListing: "未指定房源",
    replies: "{n} 条员工回复", latest: "最新回复：{name}，{when}", note: "备注：{text}", reply: "回复：{text}", agent: "经纪人：{name}", source: "来源：{text}",
    interest: "需求：{text}", outcome: "结果：{text}", by: "提交人：{name}", openAll: "打开完整列表", showAll: "显示全部 {n} 条", showFewer: "收起", openConversation: "查看对话",
  },
  ms: {
    viewing: "permintaan tontonan", enquiry: "pertanyaan", lead: "prospek", approval: "permintaan kelulusan",
    noun: "rekod", count: "{n} {noun}", countOfTotal: "{n} daripada {total} {noun}", none: "Tiada {noun}.", noListing: "Tiada hartanah khusus",
    replies: "{n} balasan staf", latest: "terkini oleh {name}, {when}", note: "Nota: {text}", reply: "Balasan: {text}", agent: "Ejen: {name}", source: "Sumber: {text}",
    interest: "Minat: {text}", outcome: "Keputusan: {text}", by: "oleh {name}", openAll: "Buka senarai penuh", showAll: "Tunjuk semua {n}", showFewer: "Tunjuk kurang", openConversation: "Perbualan",
  },
};

/** "2 viewing request(s)" / "10 of 42 approval request(s)" in the reader's language. */
export function recordCountText(props: Pick<RecordListProps, "recordType" | "rows" | "total">, lang: ChatLanguage): string {
  const text = RECORD_LIST_TEXT[lang];
  const values = { n: props.rows.length, total: props.total ?? props.rows.length, noun: text[props.recordType] };
  return props.total !== undefined && props.total > props.rows.length ? fillText(text.countOfTotal, values) : fillText(text.count, values);
}

/** The small facts under a row's title, per record type (empty values left out). */
export function rowFacts(recordType: RecordType, row: RecordRow, lang: ChatLanguage): string[] {
  const text = RECORD_LIST_TEXT[lang];
  const facts: (string | null | false | undefined)[] =
    recordType === "viewing" ? [row.person, row.note && fillText(text.note, { text: row.note }), row.reply && fillText(text.reply, { text: row.reply })]
    : recordType === "enquiry" ? [row.type && enumCodeLabel(row.type), row.person, row.replies !== undefined && fillText(text.replies, { n: row.replies }), row.lastBy && row.lastWhen && fillText(text.latest, { name: row.lastBy, when: row.lastWhen }), row.agent && fillText(text.agent, { name: row.agent })]
    : recordType === "lead" ? [row.phone, row.source && fillText(text.source, { text: leadSourceLabel(row.source) }), row.interest && fillText(text.interest, { text: row.interest }), row.agent && fillText(text.agent, { name: row.agent })]
    : [row.type && enumCodeLabel(row.type), row.person && fillText(text.by, { name: row.person }), row.outcome && fillText(text.outcome, { text: row.outcome })];
  return facts.filter((fact): fact is string => typeof fact === "string" && fact.length > 0);
}

/** The row's title as text (an enquiry without a listing says so). */
export function rowTitle(row: RecordRow, lang: ChatLanguage): string {
  return row.title ?? RECORD_LIST_TEXT[lang].noListing;
}

const clip = (value: string, max: number) => (value.length <= max ? value : `${value.slice(0, max - 1)}…`);

export const recordListSpec = defineComponent<RecordListProps, RecordListOptions, RecordListState>({
  id: "record-list",
  version: 1,
  title: { en: "Records", zh: "记录", ms: "Rekod" },
  whenToUse: "Viewing requests, enquiries, leads or the approval queue (appointments_list, enquiries_list, leads_list, approvals_list) as rows with status badges.",
  props: recordListProps,
  options: recordListOptions,
  state: recordListState,
  roles: ["ADMIN", "AGENT", "USER"],
  sources: [
    { tool: "appointments_list", default: true, skeleton: expectedRows, present: presentRecords("viewing") },
    { tool: "enquiries_list", default: true, skeleton: expectedRows, present: presentRecords("enquiry") },
    { tool: "leads_list", default: true, roles: ["ADMIN", "AGENT"], skeleton: expectedRows, present: presentRecords("lead") },
    { tool: "approvals_list", default: true, roles: ["ADMIN"], skeleton: expectedRows, present: presentRecords("approval") },
  ],
  actions: {
    open: { kind: "navigate" },
    openConversation: {
      kind: "prompt",
      template: {
        en: "Show me the full conversation of the enquiry about \"{title}\" (id {id}).",
        zh: "请显示关于「{title}」的咨询的完整对话（id {id}）。",
        ms: "Tunjukkan perbualan penuh pertanyaan tentang \"{title}\" (id {id}).",
      },
    },
    // row actions: payload = the write tool's args; the gate checks ownership and status (preflight)
    cancelViewing: { kind: "propose", tool: "viewing_cancel" },
    answerViewing: { kind: "propose", tool: "appointment_update" },
    replyEnquiry: { kind: "propose", tool: "enquiry_reply" },
    leadStatus: { kind: "propose", tool: "lead_write" },
    proposed: { kind: "state", persist: true },
  },
  variants: {
    narrow: "each record: title + status badge, then its time and facts (wrapping); first 5, \"Show all n\"",
    regular: "the same list, first 8",
    wide: "every record (Expand dialog)",
  },
  limits: { maxItems: MAX_ROWS, maxBytes: GENUI_LIMITS.propsMaxBytes },
  fallback(props, lang) {
    const text = RECORD_LIST_TEXT[lang];
    if (props.rows.length === 0) return fillText(text.none, { noun: text[props.recordType] });
    const head = `${props.title ? `${props.title} — ` : ""}${recordCountText(props, lang)}:`;
    return [head, ...props.rows.map((row, index) => `${index + 1}. ${rowTitle(row, lang)} — ${recordStatusLabel(props.recordType, row.status)} · ${row.when}${rowFacts(props.recordType, row, lang).map((fact) => ` · ${fact}`).join("")}`)].join("\n");
  },
  replay(props, state) {
    const prepared = Object.keys(state?.proposed ?? {}).length;
    const head = `${prepared ? `${prepared} row change(s) sent for review; ` : ""}${props.rows.length}${props.total !== undefined && props.total > props.rows.length ? ` of ${props.total}` : ""} ${props.recordType} record(s)`;
    return clip(props.rows.length ? `${head}: ${props.rows.map((row) => `${row.id} ${row.status.toLowerCase()}`).join(", ")}` : `${head}: none`, GENUI_LIMITS.replayMaxChars);
  },
  merge(current, incoming) {
    if (current.recordType !== incoming.recordType) return current;
    const seen = new Set(current.rows.map((row) => row.id));
    const rows = [...current.rows, ...incoming.rows.filter((row) => !seen.has(row.id))].slice(0, MAX_ROWS);
    // two result sets: their totals no longer describe one query
    return { recordType: current.recordType, rows, ...(current.link ? { link: current.link } : {}), ...(current.title ? { title: current.title } : {}) };
  },
});
