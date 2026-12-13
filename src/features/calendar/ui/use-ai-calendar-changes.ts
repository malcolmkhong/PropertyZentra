"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import type { CalendarChangeDetail, CalendarItem } from "../types";
import { CALENDAR_CHANGE_EVENT } from "../lib/calendar-events";

export { dispatchCalendarChange } from "../lib/calendar-events";

export function useAiCalendarChanges(initial: CalendarItem[]) {
  const router = useRouter();
  const [items, setItems] = useState(initial);
  const [marker, setMarker] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    queueMicrotask(() => {
      if (!cancelled) setItems(initial);
    });
    return () => { cancelled = true; };
  }, [initial]);

  useEffect(() => {
    function onChange(event: Event) {
      const detail = (event as CustomEvent<CalendarChangeDetail>).detail;
      if (!detail?.action) return;
      setItems((current) => {
        if (detail.action === "create" && detail.appointmentId) {
          if (current.some((item) => item.id === detail.appointmentId)) return current;
          return [
            ...current,
            {
              id: detail.appointmentId,
              source: "ENTRY",
              kind: "OWN_ENTRY",
              date: detail.date ?? new Date().toISOString(),
              title: detail.title ?? "Entry added by PropertyZentra",
              subtitle: "Added in this session",
              status: detail.status ?? "CONFIRMED",
            },
          ];
        }
        return current.map((item) => {
          if (detail.appointmentId && item.id !== detail.appointmentId) return item;
          return {
            ...item,
            date: detail.date ?? item.date,
            status: detail.action === "cancel" ? "CANCELLED" : detail.status ?? item.status,
            title: detail.title ?? item.title,
          };
        });
      });
      setMarker(`AI ${detail.action} calendar`);
      window.setTimeout(() => setMarker(null), 5000);
      window.setTimeout(() => router.refresh(), 800);
    }
    window.addEventListener(CALENDAR_CHANGE_EVENT, onChange as EventListener);
    return () => window.removeEventListener(CALENDAR_CHANGE_EVENT, onChange as EventListener);
  }, [router]);

  return { items, setItems, marker };
}
