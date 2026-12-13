import { labelize } from "@/lib/core/format";
import { VIEWING_STATUS_BADGE } from "@/lib/core/status-badges";
import type { CalendarEntryInput, CalendarItem, CalendarItemKind } from "../types";

const TZ = "Asia/Kuala_Lumpur";

const dateTimeFormat = new Intl.DateTimeFormat("en-GB", {
  timeZone: TZ,
  weekday: "short",
  day: "numeric",
  month: "short",
  hour: "2-digit",
  minute: "2-digit",
});
const timeFormat = new Intl.DateTimeFormat("en-GB", { timeZone: TZ, hour: "2-digit", minute: "2-digit" });
const dayFormat = new Intl.DateTimeFormat("en-GB", { timeZone: TZ, weekday: "short", day: "numeric", month: "short" });
const monthFormat = new Intl.DateTimeFormat("en-GB", { timeZone: TZ, month: "long", year: "numeric" });

export function formatCalendarDateTime(value: string | Date): string {
  return dateTimeFormat.format(new Date(value));
}

export function formatCalendarTime(value: string | Date): string {
  return timeFormat.format(new Date(value));
}

export function formatCalendarDay(value: string | Date): string {
  return dayFormat.format(new Date(value));
}

export function formatCalendarMonth(value: string | Date): string {
  return monthFormat.format(new Date(value));
}

export function calendarDayKey(value: string | Date): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: TZ,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date(value));
  const get = (type: string) => parts.find((part) => part.type === type)?.value ?? "00";
  return `${get("year")}-${get("month")}-${get("day")}`;
}

export function calendarMonthKey(value: string | Date): string {
  return calendarDayKey(value).slice(0, 7);
}

export function monthGrid(year: number, month: number): Date[] {
  const first = new Date(Date.UTC(year, month, 1));
  const mondayOffset = (first.getUTCDay() + 6) % 7;
  const start = new Date(Date.UTC(year, month, 1 - mondayOffset));
  return Array.from({ length: 42 }, (_, index) => new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth(), start.getUTCDate() + index)));
}

export function addMonths(value: Date, amount: number): Date {
  return new Date(Date.UTC(value.getUTCFullYear(), value.getUTCMonth() + amount, 1));
}

export function startOfIsoWeek(value: Date): Date {
  const day = new Date(Date.UTC(value.getUTCFullYear(), value.getUTCMonth(), value.getUTCDate()));
  const offset = (day.getUTCDay() + 6) % 7;
  return new Date(Date.UTC(day.getUTCFullYear(), day.getUTCMonth(), day.getUTCDate() - offset));
}

export function addDays(value: Date, amount: number): Date {
  return new Date(Date.UTC(value.getUTCFullYear(), value.getUTCMonth(), value.getUTCDate() + amount));
}

export function statusLabel(status: string): string {
  return labelize(status);
}

export function statusClass(status: string): string {
  const calendarOnly: Record<string, string> = {
    PROPOSED: "border-amber-300 bg-amber-50 text-amber-900",
    NO_SHOW: "border-red-200 bg-red-50 text-red-800",
    CONFIRMED: "border-bronze-light bg-bronze-100 text-bronze-dark",
  };
  return calendarOnly[status] ?? VIEWING_STATUS_BADGE[status] ?? "border-bronze-light bg-bronze-100 text-bronze-dark";
}

export function isCancelledStatus(status: string): boolean {
  return ["CANCELLED", "DECLINED"].includes(status);
}

export function isViewingItem(item: CalendarItem): boolean {
  return item.source === "APPOINTMENT" && item.kind === "VIEWING";
}

/** Keep the Malaysia-local clock time while moving an item to another calendar day. */
export function moveIsoToDay(iso: string, dayKey: string): string {
  const local = datetimeLocalValue(iso);
  return datetimeLocalToIso(`${dayKey}T${local.slice(11)}`);
}

export function kindLabel(kind: CalendarItemKind): string {
  const labels: Record<CalendarItemKind, string> = {
    VIEWING: "Viewing",
    PERSONAL: "Personal",
    MEETING: "Meeting",
    MILESTONE: "Milestone",
    BUSY: "Busy",
    OWN_ENTRY: "My entry",
  };
  return labels[kind];
}

export function kindClass(kind: CalendarItemKind): string {
  const classes: Record<CalendarItemKind, string> = {
    VIEWING: "border-emerald-200 bg-emerald-50 text-emerald-800",
    PERSONAL: "border-bronze-light bg-bronze-100 text-bronze-dark",
    MEETING: "border-sky-200 bg-sky-50 text-sky-800",
    MILESTONE: "border-amber-200 bg-amber-50 text-amber-900",
    BUSY: "border-slate-200 bg-slate-100 text-slate-700",
    OWN_ENTRY: "border-bronze-light bg-bronze-50 text-bronze-dark",
  };
  return classes[kind];
}

export function activeStatuses(status: string): boolean {
  return !["COMPLETED", "CANCELLED", "DECLINED"].includes(status);
}

export function googleCalendarHref(item: CalendarItem): string {
  const start = new Date(item.date);
  const end = item.endDate ? new Date(item.endDate) : new Date(start.getTime() + 60 * 60 * 1000);
  const stamp = (value: Date) => value.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
  const params = new URLSearchParams({
    action: "TEMPLATE",
    text: item.title,
    dates: `${stamp(start)}/${stamp(end)}`,
    details: [
      item.subtitle,
      item.location ? `Location: ${item.location}` : "",
      item.note ? `Note: ${item.note}` : "",
      item.href ? `Details: ${new URL(item.href, "https://propertyzentra.com").toString()}` : "",
    ].filter(Boolean).join("\n"),
    location: item.location ?? "",
  });
  return `https://calendar.google.com/calendar/render?${params.toString()}`;
}

export function googleMapsHref(item: CalendarItem): string {
  const query = [item.title, item.location, item.propertyTitle].filter(Boolean).join(" ");
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}`;
}

export function icsHref(item: CalendarItem): string {
  const start = new Date(item.date);
  const end = item.endDate ? new Date(item.endDate) : new Date(start.getTime() + 60 * 60 * 1000);
  const stamp = (value: Date) => value.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
  const escape = (value: string) => value.replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\n/g, "\\n");
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//PropertyZentra//Calendar//EN",
    "BEGIN:VEVENT",
    `UID:${item.id}@propertyzentra.local`,
    `DTSTAMP:${stamp(start)}`,
    `DTSTART:${stamp(start)}`,
    `DTEND:${stamp(end)}`,
    `SUMMARY:${escape(item.title)}`,
    `DESCRIPTION:${escape([item.subtitle, item.note, item.responseNote].filter(Boolean).join("\n"))}`,
    `LOCATION:${escape(item.location ?? "")}`,
    "END:VEVENT",
    "END:VCALENDAR",
  ];
  return `data:text/calendar;charset=utf-8,${encodeURIComponent(lines.join("\r\n"))}`;
}

export function datetimeLocalValue(value: string | Date): string {
  const parts = new Intl.DateTimeFormat("sv-SE", {
    timeZone: TZ,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(new Date(value));
  const get = (type: string) => parts.find((part) => part.type === type)?.value ?? "00";
  return `${get("year")}-${get("month")}-${get("day")}T${get("hour")}:${get("minute")}`;
}

export function datetimeLocalToIso(value: string): string {
  return new Date(`${value}:00+08:00`).toISOString();
}

export function entryToCalendarItem(entry: {
  id: string;
  kind: string;
  title: string;
  startsAt: Date | string;
  endsAt: Date | string | null;
  location: string | null;
  notes: string | null;
}): CalendarItem {
  const kind = (["PERSONAL", "MEETING", "MILESTONE", "BUSY", "OWN_ENTRY"].includes(entry.kind)
    ? entry.kind
    : "PERSONAL") as CalendarItemKind;
  return {
    id: entry.id,
    source: "ENTRY",
    kind,
    date: new Date(entry.startsAt).toISOString(),
    endDate: entry.endsAt ? new Date(entry.endsAt).toISOString() : null,
    title: entry.title,
    subtitle: kindLabel(kind),
    status: "CONFIRMED",
    note: entry.notes,
    location: entry.location,
  };
}

export function validateEntryInput(value: unknown): CalendarEntryInput | null {
  if (!value || typeof value !== "object") return null;
  const input = value as Record<string, unknown>;
  const kind = typeof input.kind === "string" && ["PERSONAL", "MEETING", "MILESTONE", "BUSY", "OWN_ENTRY"].includes(input.kind)
    ? input.kind as CalendarItemKind
    : null;
  const title = typeof input.title === "string" ? input.title.trim() : "";
  const startsAt = typeof input.startsAt === "string" ? new Date(input.startsAt) : null;
  if (!kind || title.length < 2 || title.length > 120 || !startsAt || Number.isNaN(startsAt.getTime())) return null;
  let endsAt: Date | null = null;
  if (typeof input.endsAt === "string" && input.endsAt.trim()) {
    endsAt = new Date(input.endsAt);
    if (Number.isNaN(endsAt.getTime()) || endsAt.getTime() <= startsAt.getTime()) return null;
  }
  const clean = (key: "location" | "notes", max: number) => {
    const raw = input[key];
    if (typeof raw !== "string") return null;
    const trimmed = raw.trim();
    return trimmed ? trimmed.slice(0, max) : null;
  };
  return {
    kind,
    title,
    startsAt: startsAt.toISOString(),
    endsAt: endsAt?.toISOString() ?? null,
    location: clean("location", 200),
    notes: clean("notes", 1000),
  };
}
