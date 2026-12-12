/// <reference types="bun-types" />
import { describe, expect, test } from "bun:test";
import {
  calendarDayKey,
  datetimeLocalToIso,
  datetimeLocalValue,
  googleCalendarHref,
  validateEntryInput,
} from "@/features/calendar/lib/calendar-utils";
import type { CalendarItem } from "@/features/calendar/types";

const viewing: CalendarItem = {
  id: "a1",
  source: "APPOINTMENT",
  kind: "VIEWING",
  date: "2026-12-15T11:00:00.000Z",
  title: "Viewing · Sunway Velocity Two",
  subtitle: "KLCC · Tan Wei Jin",
  status: "SCHEDULED",
  location: "KLCC",
  href: "/property/test",
};

describe("calendar utils", () => {
  test("date keys use Malaysia timezone", () => {
    expect(calendarDayKey("2026-12-15T16:30:00.000Z")).toBe("2026-12-16");
  });

  test("datetime-local round trip uses Malaysia timezone", () => {
    const local = datetimeLocalValue("2026-12-15T11:00:00.000Z");
    expect(local).toBe("2026-12-15T19:00");
    expect(datetimeLocalToIso(local)).toBe("2026-12-15T11:00:00.000Z");
  });

  test("Google Calendar link is a templated event link", () => {
    const href = googleCalendarHref(viewing);
    expect(href.startsWith("https://calendar.google.com/calendar/render?")).toBe(true);
    expect(href).toContain("action=TEMPLATE");
    expect(decodeURIComponent(href.replace(/\+/g, " "))).toContain("Viewing · Sunway Velocity Two");
  });

  test("entry validation rejects invalid values and accepts clean input", () => {
    expect(validateEntryInput({ kind: "MILESTONE", title: "Offer decision", startsAt: "2026-12-21T10:00:00+08:00" })).not.toBeNull();
    expect(validateEntryInput({ kind: "BAD", title: "Offer decision", startsAt: "2026-12-21T10:00:00+08:00" })).toBeNull();
    expect(validateEntryInput({ kind: "PERSONAL", title: "x", startsAt: "2026-12-21T10:00:00+08:00" })).toBeNull();
  });
});
