/**
 * The fixed field catalog of action-form: for each write tool a form can prepare, its fields
 * (argument name, input type, labels in en / zh / ms, choices) and the arguments every submit
 * carries. The model only picks the tool and prefills values; it never defines a field. Pure data.
 */
import type { ChatLanguage } from "@/lib/chat/chat-i18n";
import { enumCodeLabel, labelize } from "@/lib/core/format";
import { LEAD_STATUSES, leadStatusLabel } from "@/lib/services/lead-status";

/** `listing`: a listing picked from the conversation's cards (sent as its slug), else its name or link typed in. */
export type FormFieldType = "text" | "email" | "tel" | "number" | "textarea" | "select" | "datetime" | "listing" | "hidden";

export type FormField = {
  /** the tool argument */
  name: string;
  type: FormFieldType;
  label: Record<ChatLanguage, string>;
  required?: boolean;
  /** select: the stored codes (shown with their labels) */
  choices?: readonly string[];
  /** text / textarea: most characters (textareas show a counter) */
  maxLength?: number;
  /** textarea: fewest characters (the counter says so until reached) */
  minLength?: number;
  /** datetime: the picker allows only now … this many days ahead (Malaysia time) */
  daysAhead?: number;
};

/** Malaysia is UTC+8 all year (no daylight saving). */
const MALAYSIA_OFFSET_MS = 8 * 60 * 60 * 1000;

/** An instant as a `datetime-local` value in Malaysia time ("2026-12-10T15:00"). */
export function malaysiaInputValue(at: Date | number): string {
  return new Date(new Date(at).getTime() + MALAYSIA_OFFSET_MS).toISOString().slice(0, 16);
}

/** The picker's window of a datetime field with `daysAhead`: from the next minute to that many days ahead. */
export function dateTimeWindow(field: FormField, now: number = Date.now()): { min: string; max: string } | null {
  if (field.type !== "datetime" || !field.daysAhead) return null;
  return { min: malaysiaInputValue(now + 60_000), max: malaysiaInputValue(now + field.daysAhead * 24 * 60 * 60 * 1000) };
}

export type FormTool = {
  /** arguments sent with every submit ({ action: "create" }) */
  fixed?: Record<string, string>;
  fields: readonly FormField[];
};

const label = (en: string, zh: string, ms: string): Record<ChatLanguage, string> => ({ en, zh, ms });

const VIEWING_ANSWERS = ["SCHEDULED", "DECLINED", "COMPLETED", "CANCELLED"] as const;
const LISTING_STATUSES = ["ACTIVE", "INACTIVE", "SOLD", "RENTED"] as const;
/** Viewings can be requested up to ~4 months ahead (services/appointments.ts MAX_AHEAD_MS = 120 days). */
const VIEWING_DAYS_AHEAD = 120;

/** Write tools an action-form can prepare (each submit goes through the gate → the usual confirmation card). */
export const FORM_TOOLS = {
  alert_write: {
    fixed: { action: "create" },
    fields: [
      { name: "property", type: "listing", label: label("Listing", "房源", "Hartanah"), maxLength: 200 },
      { name: "area", type: "text", label: label("Or an area", "或地区", "Atau kawasan"), maxLength: 120 },
      { name: "targetPrice", type: "number", required: true, label: label("Target price (RM)", "目标价格（RM）", "Harga sasaran (RM)") },
      { name: "condition", type: "select", choices: ["BELOW", "ABOVE"], label: label("Alert when the price is", "价格条件", "Maklumkan apabila harga") },
    ],
  },
  lead_write: {
    fields: [
      { name: "id", type: "hidden", label: label("Lead", "潜在客户", "Prospek") },
      { name: "name", type: "text", label: label("Name", "姓名", "Nama"), maxLength: 120 },
      { name: "phone", type: "tel", label: label("Phone", "电话", "Telefon"), maxLength: 40 },
      { name: "email", type: "email", label: label("Email", "电邮", "E-mel"), maxLength: 160 },
      { name: "status", type: "select", choices: LEAD_STATUSES, label: label("Status", "状态", "Status") },
      { name: "source", type: "text", label: label("Source", "来源", "Sumber"), maxLength: 60 },
      { name: "interest", type: "text", label: label("Interest", "需求", "Minat"), maxLength: 200 },
      { name: "notes", type: "textarea", label: label("Notes", "备注", "Nota"), maxLength: 2000 },
    ],
  },
  appointment_create: {
    fields: [
      { name: "propertySlug", type: "listing", required: true, label: label("Listing", "房源", "Hartanah"), maxLength: 200 },
      { name: "preferredAt", type: "datetime", required: true, label: label("Date and time (Malaysia time)", "日期和时间（马来西亚时间）", "Tarikh dan masa (waktu Malaysia)") },
      { name: "guestName", type: "text", label: label("Guest name", "客户姓名", "Nama tetamu"), maxLength: 120 },
      { name: "guestEmail", type: "email", label: label("Guest email", "客户电邮", "E-mel tetamu"), maxLength: 160 },
      { name: "guestPhone", type: "tel", label: label("Guest phone", "客户电话", "Telefon tetamu"), maxLength: 40 },
      { name: "note", type: "textarea", label: label("Note", "备注", "Nota"), maxLength: 1000 },
    ],
  },
  appointment_update: {
    fields: [
      { name: "id", type: "hidden", required: true, label: label("Viewing request", "看房请求", "Permintaan tontonan") },
      { name: "status", type: "select", required: true, choices: VIEWING_ANSWERS, label: label("Status", "状态", "Status") },
      { name: "responseNote", type: "textarea", label: label("Note to the requester", "给预约人的备注", "Nota kepada peminta"), maxLength: 1000 },
    ],
  },
  profile_update: {
    fields: [
      { name: "name", type: "text", label: label("Name", "姓名", "Nama"), maxLength: 80 },
      { name: "phone", type: "tel", label: label("Phone", "电话", "Telefon"), maxLength: 40 },
      { name: "agency", type: "text", label: label("Agency", "中介公司", "Agensi"), maxLength: 120 },
      { name: "bio", type: "textarea", label: label("About you", "个人简介", "Tentang anda"), maxLength: 2000 },
    ],
  },
  property_update: {
    fields: [
      { name: "id", type: "hidden", required: true, label: label("Listing", "房源", "Hartanah") },
      { name: "price", type: "number", label: label("Asking price (RM)", "要价（RM）", "Harga diminta (RM)") },
      { name: "status", type: "select", choices: LISTING_STATUSES, label: label("Status", "状态", "Status") },
    ],
  },
  enquiry_reply: {
    fields: [
      { name: "inquiryId", type: "hidden", required: true, label: label("Enquiry", "咨询", "Pertanyaan") },
      { name: "message", type: "textarea", required: true, label: label("Your reply", "您的回复", "Balasan anda"), maxLength: 4000 },
    ],
  },
  // member self-service on a listing (the listing page's forms; services/appointments.ts, enquiries.ts)
  viewing_request_create: {
    fields: [
      { name: "listing", type: "hidden", required: true, label: label("Listing", "房源", "Hartanah") },
      { name: "preferredAt", type: "datetime", required: true, daysAhead: VIEWING_DAYS_AHEAD, label: label("Preferred date and time (Malaysia time)", "希望的日期和时间（马来西亚时间）", "Tarikh dan masa pilihan (waktu Malaysia)") },
      { name: "note", type: "textarea", label: label("Note for the agent (optional)", "给经纪人的备注（可选）", "Nota untuk ejen (pilihan)"), maxLength: 1000 },
    ],
  },
  enquiry_create: {
    fields: [
      { name: "listing", type: "hidden", required: true, label: label("Listing", "房源", "Hartanah") },
      { name: "message", type: "textarea", required: true, label: label("Your question to the agent", "您想问经纪人的问题", "Soalan anda kepada ejen"), minLength: 10, maxLength: 5000 },
      { name: "phone", type: "tel", label: label("Phone (optional — your profile phone otherwise)", "电话（可选，默认使用资料中的电话）", "Telefon (pilihan — jika tidak, telefon profil anda)"), maxLength: 40 },
    ],
  },
} as const satisfies Record<string, FormTool>;

export type FormToolName = keyof typeof FORM_TOOLS;
export const FORM_TOOL_NAMES = Object.keys(FORM_TOOLS) as FormToolName[];

export function formTool(name: string): FormTool | undefined {
  return Object.hasOwn(FORM_TOOLS, name) ? (FORM_TOOLS as Record<string, FormTool>)[name] : undefined;
}

/** A listing link pasted into a listing field ("https://…/property/binjai-8-20?x") → its slug; other text unchanged. */
export function listingRef(text: string): string {
  return /\/property\/([^/?#\s]+)/.exec(text)?.[1] ?? text;
}

/** A choice code as the screens write it ("BELOW" → "Below", "IN_PROGRESS" → "In Progress"). */
export function choiceLabel(code: string): string {
  // lead statuses read as the leads screens write them (CONVERTED → "Deal closed")
  if ((LEAD_STATUSES as readonly string[]).includes(code)) return leadStatusLabel(code);
  const known = enumCodeLabel(code);
  return known === code ? labelize(code) : known;
}
