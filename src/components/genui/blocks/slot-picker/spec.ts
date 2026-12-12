/**
 * slot-picker (GENUI-DESIGN §3): the real viewing slots returned by viewing_slots (or supplied
 * through ui_show {slots, ...}) as a compact Malaysia-time day/time grid. Selecting a slot only
 * chooses it in the card; the review button PREPARES the write through `propose` → gate → the
 * usual confirmation card. Static spec: zod only, no React, no DB, no service imports.
 */
import { z } from "zod";
import type { ChatLanguage } from "@/lib/chat/chat-i18n";
import { defineComponent, GENUI_LIMITS, UI_SHOW_TOOL, type PresentInput, type PresentResult } from "@/lib/genui/types";

export const SLOT_PICKER_TIME_ZONE = "Asia/Kuala_Lumpur";
export const MAX_SLOTS = 48;

const malaysiaDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use YYYY-MM-DD (Malaysia date)");

const slot = z.object({
  startsAt: z.string().refine((value) => !Number.isNaN(new Date(value).getTime()), "Invalid start time"),
  label: z.string().min(1).max(40),
  available: z.boolean(),
  reason: z.string().max(160).optional(),
});
export type ViewingSlot = z.infer<typeof slot>;

const slots = z.array(slot).min(1).max(MAX_SLOTS);

const slotPickerProps = z.object({
  propertyId: z.string().min(1).max(64),
  propertyTitle: z.string().max(160).optional(),
  date: malaysiaDate.optional(),
  slots,
  mode: z.enum(["booking", "reschedule"]).optional(),
  appointmentId: z.string().max(64).optional(),
});
export type SlotPickerProps = z.infer<typeof slotPickerProps>;

/** ui_show options mirror the props; the model may not invent unavailable slots. */
const slotPickerOptions = z.strictObject({
  propertyId: z.string().min(1).max(64),
  propertyTitle: z.string().max(160).optional(),
  date: malaysiaDate.optional(),
  slots,
  mode: z.enum(["booking", "reschedule"]).optional(),
  appointmentId: z.string().max(64).optional(),
});
export type SlotPickerOptions = z.infer<typeof slotPickerOptions>;

/** The approve card prepared by a review action (set by the block interactions API). */
const slotPickerState = z.object({ submitted: z.string().max(64).optional() });
export type SlotPickerState = z.infer<typeof slotPickerState>;

/** Tool data contract of viewing_slots (executors/calendar.ts). */
const viewingSlotsData = slotPickerProps.extend({ kind: z.literal("viewing_slots"), timezone: z.string().max(40).optional() });

const clock = new Intl.DateTimeFormat("en-MY", {
  timeZone: SLOT_PICKER_TIME_ZONE,
  hour: "numeric",
  minute: "2-digit",
});

/** A slot label as Malaysia time, as the grid and the fallback both show it. */
export function slotTimeLabel(value: string): string {
  const at = new Date(value);
  if (Number.isNaN(at.getTime())) return value;
  return clock.format(at);
}

function presentSlots(input: PresentInput, options: SlotPickerOptions): PresentResult<SlotPickerProps> {
  if (input.tool === UI_SHOW_TOOL) {
    const chosen = options?.slots
      ? options
      : (() => {
          const own = slotPickerOptions.safeParse((input.args as { options?: unknown }).options);
          return own.success ? own.data : null;
        })();
    if (!chosen) return null;
    const { propertyId, propertyTitle, date, slots: shown, mode, appointmentId } = chosen;
    return { props: { propertyId, propertyTitle, date, slots: shown, mode, appointmentId } };
  }
  if (input.tool !== "viewing_slots" || input.outcome !== "EXECUTED" || !input.result?.data) return null;
  const parsed = viewingSlotsData.safeParse(input.result.data);
  if (!parsed.success) return null;
  const { propertyId, propertyTitle, date, slots: shown, mode, appointmentId } = parsed.data;
  return { props: { propertyId, propertyTitle, date, slots: shown, mode, appointmentId } };
}

export const SLOT_PICKER_TEXT: Record<ChatLanguage, {
  title: string; available: string; unavailable: string; review: string; selected: string;
  choose: string; timezone: string; noSelection: string; failed: string; rescheduleReason: string;
}> = {
  en: {
    title: "Viewing times", available: "Open", unavailable: "Taken", review: "Review slot",
    selected: "Selected", choose: "Choose", timezone: "Malaysia time", noSelection: "Choose an open slot first.",
    failed: "That slot could not be sent for review.", rescheduleReason: "Rescheduled from the viewing slot picker.",
  },
  zh: {
    title: "看房时段", available: "可预约", unavailable: "已占用", review: "确认时段",
    selected: "已选择", choose: "选择", timezone: "马来西亚时间", noSelection: "请先选择一个可预约时段。",
    failed: "该时段无法提交确认。", rescheduleReason: "从看房时段选择器改期。",
  },
  ms: {
    title: "Masa tontonan", available: "Tersedia", unavailable: "Ditaken", review: "Semak slot",
    selected: "Dipilih", choose: "Pilih", timezone: "Waktu Malaysia", noSelection: "Pilih slot yang tersedia dulu.",
    failed: "Slot itu tidak dapat dihantar untuk semakan.", rescheduleReason: "Dijadualkan semula melalui pemilih slot tontonan.",
  },
};

/**
 * One static propose action per write tool (like action-form): booking uses viewing_request_create
 * / hold, rescheduling uses appointment_propose_time. The spec format binds one tool per action.
 */
export const slotPickerSpec = defineComponent<SlotPickerProps, SlotPickerOptions, SlotPickerState>({
  id: "slot-picker",
  version: 1,
  title: { en: "Viewing slots", zh: "看房时段", ms: "Slot tontonan" },
  whenToUse: "viewing_slots or ui_show {slots,...}: Malaysia-time viewing slot grid; booking → viewing_request_create, reschedule → appointment_propose_time.",
  props: slotPickerProps,
  options: slotPickerOptions,
  state: slotPickerState,
  roles: ["ADMIN", "AGENT", "USER"],
  sources: [
    { tool: "viewing_slots", default: true, present: presentSlots, skeleton: (args, options) => ({ slots: options.slots ?? [] }) },
    { tool: UI_SHOW_TOOL, present: presentSlots, skeleton: (_args, options) => ({ slots: options.slots ?? [] }) },
  ],
  actions: {
    choose: { kind: "propose", tool: "viewing_request_create" },
    chooseReschedule: { kind: "propose", tool: "appointment_propose_time" },
    hold: { kind: "propose", tool: "viewing_request_create" },
  },
  variants: {
    narrow: "two columns, 44 px tap targets, unavailable slots greyed out, review full width",
    regular: "three columns with the selected slot outlined",
    wide: "four columns, same compact grid in the Expand dialog",
  },
  limits: { maxItems: MAX_SLOTS, maxBytes: 10 * 1024 },
  fallback(props, lang) {
    const text = SLOT_PICKER_TEXT[lang];
    return [
      `${text.title}${props.propertyTitle ? ` — ${props.propertyTitle}` : ""}${props.date ? ` (${props.date}, ${text.timezone})` : ""}:`,
      ...props.slots.map((item) => `- ${item.label}: ${item.available ? text.available : `${text.unavailable}${item.reason ? ` (${item.reason})` : ""}`}`),
    ].join("\n").slice(0, GENUI_LIMITS.replayMaxChars);
  },
  replay(props, state) {
    const open = props.slots.filter((item) => item.available).length;
    const line = `slot-picker ${props.propertyTitle ?? props.propertyId}${props.date ? ` ${props.date}` : ""} (${open}/${props.slots.length} open${state?.submitted ? ", reviewing" : ""})`;
    return line.length <= GENUI_LIMITS.replayMaxChars ? line : `${line.slice(0, GENUI_LIMITS.replayMaxChars - 1)}…`;
  },
});
