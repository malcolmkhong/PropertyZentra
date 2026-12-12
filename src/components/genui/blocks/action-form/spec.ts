/**
 * action-form (GENUI-DESIGN.md §3.3, §3.8): a small form that PREPARES a change — price alert,
 * lead, viewing, profile, listing price / status, enquiry reply, a member's viewing request /
 * enquiry on a listing (listing-cards opens the same fields inline, form.tsx). The model shows it with the
 * pseudo-tool ui_show ({ component: "action-form", options: { tool, values } }); the fields come
 * from the fixed catalog (fields.ts), the model only prefills values. "Review change" sends the
 * values as the tool's arguments through the gate (`propose`): the usual confirmation card follows
 * (two steps for everyone, owner decision 4). Pure: zod only, no React, no DB.
 */
import { z } from "zod";
import type { ChatLanguage } from "@/lib/chat/chat-i18n";
import { toolByName } from "@/lib/ai/tools/catalog";
import { defineComponent, GENUI_LIMITS, UI_SHOW_TOOL, type BlockAction, type PresentInput, type PresentResult } from "@/lib/genui/types";
import { FORM_TOOLS, FORM_TOOL_NAMES, choiceLabel, formTool, listingRef, type FormField, type FormToolName } from "./fields";

const fieldValue = z.union([z.string().max(4000), z.number().finite(), z.boolean()]);

const actionFormProps = z.object({
  tool: z.enum(FORM_TOOL_NAMES as [FormToolName, ...FormToolName[]]),
  /** prefilled values, only fields of the tool's catalog */
  values: z.record(z.string(), fieldValue),
  title: z.string().max(GENUI_LIMITS.optionTitleMaxChars).optional(),
});
export type ActionFormProps = z.infer<typeof actionFormProps>;

const actionFormOptions = z.strictObject({
  tool: z.enum(FORM_TOOL_NAMES as [FormToolName, ...FormToolName[]]).optional(),
  values: z.record(z.string(), fieldValue).optional(),
  title: z.string().min(1).max(GENUI_LIMITS.optionTitleMaxChars).optional(),
});
export type ActionFormOptions = z.infer<typeof actionFormOptions>;

/** The approval the submit prepared — set by the server after a successful propose (the form then shows that card's live status). */
const actionFormState = z.strictObject({ submitted: z.string().min(1).max(64).optional() });
export type ActionFormState = z.infer<typeof actionFormState>;

/** A prefilled value in the field's type; undefined = left out (unknown field, wrong type, not a choice). */
export function fieldValueFor(field: FormField, raw: unknown): string | number | undefined {
  if (raw === undefined || raw === null || raw === "") return undefined;
  if (field.type === "number") {
    const value = typeof raw === "number" ? raw : Number(String(raw).replace(/[,\s]|^RM/gi, ""));
    return Number.isFinite(value) ? value : undefined;
  }
  const text = typeof raw === "string" || typeof raw === "number" ? String(raw).trim() : "";
  if (!text) return undefined;
  if (field.type === "select") return field.choices?.includes(text.toUpperCase()) ? text.toUpperCase() : undefined;
  if (field.type === "datetime") {
    // the picker's own form ("2026-12-10T15:00"); "2026-12-10 15:00" is accepted, anything else left out
    const match = /^(\d{4}-\d{2}-\d{2})[T ](\d{2}:\d{2})(:\d{2}(\.\d{1,3})?)?$/.exec(text);
    return match ? `${match[1]}T${match[2]}` : undefined;
  }
  if (field.type === "listing") return listingRef(text).slice(0, field.maxLength ?? 200);
  return text.slice(0, field.maxLength ?? 200);
}

/** The first field the submit cannot send: a required one left empty, or text shorter than its minimum. */
export function missingField(tool: FormToolName, values: Record<string, string | number>): { field: FormField; reason: "required" | "tooShort" } | null {
  for (const field of FORM_TOOLS[tool].fields as readonly FormField[]) {
    const value = values[field.name];
    if (field.required && value === undefined) return { field, reason: "required" };
    if (field.minLength && value !== undefined && String(value).length < field.minLength) return { field, reason: "tooShort" };
  }
  return null;
}

/** The values of the tool's fields only, coerced to their types. */
export function formValues(tool: FormToolName, raw: Record<string, unknown> | undefined): Record<string, string | number> {
  const values: Record<string, string | number> = {};
  for (const field of FORM_TOOLS[tool].fields) {
    const value = fieldValueFor(field, raw?.[field.name]);
    if (value !== undefined) values[field.name] = value;
  }
  return values;
}

/** The submit's tool arguments: fixed ones + the filled fields; null when a required field is empty or a text is too short. */
export function submitArgs(tool: FormToolName, raw: Record<string, unknown>): Record<string, string | number> | null {
  const values = formValues(tool, raw);
  if (missingField(tool, values)) return null;
  return { ...(formTool(tool)!.fixed ?? {}), ...values };
}

/** ui_show options: the engine passes them validated; the step's own args otherwise (stored blocks, tests). */
function formOptions(input: PresentInput, options: ActionFormOptions): ActionFormOptions | null {
  const asked = (input.args as { component?: unknown }).component;
  if (asked !== undefined && asked !== "action-form") return null; // another ui_show component
  if (options.tool) return options;
  const own = actionFormOptions.safeParse((input.args as { options?: unknown }).options);
  return own.success && own.data.tool ? own.data : null;
}

function presentForm(input: PresentInput, options: ActionFormOptions): PresentResult<ActionFormProps> {
  const chosen = formOptions(input, options);
  if (!chosen?.tool) return null;
  // the form may only prepare a change this assistant's role can make (the gate checks again on submit)
  if (!toolByName(chosen.tool)?.roles.includes(input.role)) return null;
  return { props: { tool: chosen.tool, values: formValues(chosen.tool, chosen.values), ...(chosen.title ? { title: chosen.title } : {}) } };
}

const TOOL_TITLE: Record<ChatLanguage, Record<FormToolName, string>> = {
  en: { alert_write: "New price alert", lead_write: "Lead", appointment_create: "New viewing appointment", appointment_update: "Answer the viewing request", profile_update: "Your profile", property_update: "Listing price and status", enquiry_reply: "Reply to the enquiry", viewing_request_create: "Request a viewing", enquiry_create: "Enquire about the listing" },
  zh: { alert_write: "新建价格提醒", lead_write: "潜在客户", appointment_create: "新建看房预约", appointment_update: "回复看房请求", profile_update: "个人资料", property_update: "房源价格和状态", enquiry_reply: "回复咨询", viewing_request_create: "预约看房", enquiry_create: "咨询房源" },
  ms: { alert_write: "Amaran harga baharu", lead_write: "Prospek", appointment_create: "Temu janji tontonan baharu", appointment_update: "Jawab permintaan tontonan", profile_update: "Profil anda", property_update: "Harga dan status hartanah", enquiry_reply: "Balas pertanyaan", viewing_request_create: "Minta tontonan", enquiry_create: "Tanya tentang hartanah" },
};

export type ActionFormText = {
  prepared: string; required: string; fillRequired: string; tooShort: string; atLeast: string; choose: string; noListing: string; otherListing: string; listingHint: string; titles: Record<FormToolName, string>;
};

export const ACTION_FORM_TEXT: Record<ChatLanguage, ActionFormText> = {
  en: { prepared: "Form to review", required: "required", fillRequired: "Fill in the required fields.", tooShort: "{label}: at least {n} characters.", atLeast: "at least {n}", choose: "Choose…", noListing: "No specific listing", otherListing: "Another listing…", listingHint: "Listing name or link", titles: TOOL_TITLE.en },
  zh: { prepared: "待填写的表单", required: "必填", fillRequired: "请填写必填项。", tooShort: "{label}：至少 {n} 个字符。", atLeast: "至少 {n}", choose: "请选择…", noListing: "不指定房源", otherListing: "其他房源…", listingHint: "房源名称或链接", titles: TOOL_TITLE.zh },
  ms: { prepared: "Borang untuk disemak", required: "wajib", fillRequired: "Isi ruangan wajib.", tooShort: "{label}: sekurang-kurangnya {n} aksara.", atLeast: "sekurang-kurangnya {n}", choose: "Pilih…", noListing: "Tiada hartanah tertentu", otherListing: "Hartanah lain…", listingHint: "Nama atau pautan hartanah", titles: TOOL_TITLE.ms },
};

const valueText = (field: FormField, value: string | number) => (field.type === "select" ? choiceLabel(String(value)) : String(value));

/** One propose action per form tool (key = tool name): the submit runs that tool through the gate. */
const proposeActions = Object.fromEntries(FORM_TOOL_NAMES.map((tool) => [tool, { kind: "propose", tool } satisfies BlockAction]));

const clip = (text: string, max: number) => (text.length <= max ? text : `${text.slice(0, max - 1)}…`);

export const actionFormSpec = defineComponent<ActionFormProps, ActionFormOptions, ActionFormState>({
  id: "action-form",
  version: 1,
  title: { en: "Form", zh: "表单", ms: "Borang" },
  whenToUse: "ui_show {\"component\":\"action-form\",\"options\":{tool,values}}; tool: alert_write|lead_write|appointment_*|profile_update|property_update|enquiry_*|viewing_*",
  props: actionFormProps,
  options: actionFormOptions,
  state: actionFormState,
  roles: ["ADMIN", "AGENT", "USER"],
  sources: [{ tool: UI_SHOW_TOOL, present: presentForm }],
  actions: proposeActions,
  variants: {
    narrow: "one field per row, full-width inputs (44 px on a phone), \"Review change\" full width",
    regular: "short fields two per row, long text full width",
    wide: "the same form (Expand dialog)",
  },
  limits: { maxBytes: 8 * 1024 },
  fallback(props, lang) {
    const text = ACTION_FORM_TEXT[lang];
    const fields = formTool(props.tool)!.fields.filter((field) => field.type !== "hidden" && props.values[field.name] !== undefined);
    return [`${text.prepared}: ${props.title ?? text.titles[props.tool]}`, ...fields.map((field) => `- ${field.label[lang]}: ${valueText(field, props.values[field.name] as string | number)}`)].join("\n");
  },
  replay(props, state) {
    const filled = Object.keys(props.values).join(", ");
    return clip(`form ${props.tool}${filled ? ` (${filled})` : ""}${state?.submitted ? " — submitted for review" : ""}`, GENUI_LIMITS.replayMaxChars);
  },
});
