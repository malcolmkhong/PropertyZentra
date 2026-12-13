import type { CalendarChangeDetail } from "../types";

export const CALENDAR_CHANGE_EVENT = "propertyzentra:calendar-change";

/** Ask mounted calendar components to show and refresh an AI-driven change. */
export function dispatchCalendarChange(detail: CalendarChangeDetail) {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent<CalendarChangeDetail>(CALENDAR_CHANGE_EVENT, { detail }));
}

export const CALENDAR_AI_TOOLS: Record<string, CalendarChangeDetail["action"]> = {
  appointment_create: "create",
  viewing_request_create: "create",
  appointment_update: "update",
  viewing_cancel: "cancel",
};
