"use client";

import { useState, type ReactNode } from "react";
import { ChevronLeft, ChevronRight, ExternalLink, Sparkles } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { useDockStore } from "@/components/chat/dock-store";
import type { CalendarItem } from "../types";
import {
  addMonths,
  calendarDayKey,
  formatCalendarDateTime,
  formatCalendarMonth,
  googleCalendarHref,
  icsHref,
  isCancelledStatus,
  kindClass,
  kindLabel,
  monthGrid,
  statusClass,
  statusLabel,
} from "../lib/calendar-utils";

export function CalendarStatusBadge({ item }: { item: CalendarItem }) {
  return (
    <Badge variant="outline" className={`text-[10px] ${item.source === "ENTRY" ? kindClass(item.kind) : statusClass(item.status)}`}>
      {item.source === "ENTRY" ? kindLabel(item.kind) : statusLabel(item.status)}
    </Badge>
  );
}

/** A pending time change always gets its own visible line, never just a colour. */
export function ProposedTimeNotice({ item, compact = false }: { item: CalendarItem; compact?: boolean }) {
  if (item.status !== "PROPOSED" || !item.proposedAt) return null;
  return (
    <div
      className={`rounded-md border border-amber-200 bg-amber-50/80 text-amber-900 ${compact ? "mt-1.5 px-2 py-1 text-[11px]" : "px-3 py-2 text-xs"}`}
    >
      <span className="font-semibold">Proposed time:</span> {formatCalendarDateTime(item.proposedAt)}
      {item.originalAt && item.originalAt !== item.proposedAt && (
        <span className="block text-[11px] text-amber-800/80">Was {formatCalendarDateTime(item.originalAt)}</span>
      )}
    </div>
  );
}

export function MiniMonth({
  anchor,
  items,
  selectedDate,
  onSelectDate,
}: {
  anchor: Date;
  items: CalendarItem[];
  selectedDate: string | null;
  onSelectDate: (key: string) => void;
}) {
  const [month, setMonth] = useState(() => new Date(Date.UTC(anchor.getUTCFullYear(), anchor.getUTCMonth(), 1)));
  const days = monthGrid(month.getUTCFullYear(), month.getUTCMonth());
  const keys = new Set(items.map((item) => calendarDayKey(item.date)));
  const todayKey = calendarDayKey(new Date());

  return (
    <div className="calendar-card rounded-lg border bg-card p-3">
      <div className="mb-2 flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => setMonth(addMonths(month, -1))}
          className="rounded-md p-1 text-muted-foreground hover:bg-muted"
          aria-label="Previous month"
        >
          <ChevronLeft className="h-4 w-4" />
        </button>
        <p className="text-xs font-medium">{formatCalendarMonth(month)}</p>
        <button
          type="button"
          onClick={() => setMonth(addMonths(month, 1))}
          className="rounded-md p-1 text-muted-foreground hover:bg-muted"
          aria-label="Next month"
        >
          <ChevronRight className="h-4 w-4" />
        </button>
      </div>
      <div className="grid grid-cols-7 gap-1 text-center text-[10px] text-muted-foreground">
        {["M", "T", "W", "T", "F", "S", "S"].map((label, index) => <span key={`${label}-${index}`}>{label}</span>)}
      </div>
      <div className="mt-1 grid grid-cols-7 gap-1">
        {days.map((day) => {
          const key = calendarDayKey(day);
          const inMonth = day.getUTCMonth() === month.getUTCMonth();
          const selected = selectedDate === key;
          return (
            <button
              key={key}
              type="button"
              onClick={() => onSelectDate(key)}
              className={`relative flex h-7 items-center justify-center rounded-md text-xs transition-colors ${
                selected ? "bg-bronze text-white" : key === todayKey ? "bg-bronze-100 font-medium text-bronze-dark" : inMonth ? "hover:bg-muted" : "text-muted-foreground/50 hover:bg-muted"
              }`}
              aria-label={`Select ${key}`}
            >
              {day.getUTCDate()}
              {keys.has(key) && <span className="absolute bottom-0.5 h-1 w-1 rounded-full bg-bronze-dark" />}
            </button>
          );
        })}
      </div>
    </div>
  );
}

export function FilterRail({
  title,
  rows,
  children,
}: {
  title: string;
  rows: { key: string; label: string; count: number; className?: string; onClick: () => void }[];
  children?: ReactNode;
}) {
  return (
    <Card className="calendar-card h-fit xl:sticky xl:top-6">
      <CardHeader className="pb-3">
        <CardTitle className="text-sm">{title}</CardTitle>
      </CardHeader>
      <CardContent className="space-y-1.5">
        {rows.map((row) => (
          <button
            key={row.key}
            type="button"
            onClick={row.onClick}
            className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-xs transition-colors hover:bg-bronze-50"
          >
            <span className={`h-2 w-2 shrink-0 rounded-full ${row.className ?? "bg-bronze"}`} />
            <span className="flex-1">{row.label}</span>
            <span className="text-muted-foreground">{row.count}</span>
          </button>
        ))}
        {children}
      </CardContent>
    </Card>
  );
}

export function CalendarToolbar({
  title,
  subtitle,
  dateLabel,
  actions,
  views,
  activeView,
  onView,
}: {
  title: string;
  subtitle: string;
  dateLabel?: string;
  actions?: ReactNode;
  views?: string[];
  activeView?: string;
  onView?: (view: string) => void;
}) {
  return (
    <Card className="calendar-card">
      <CardContent className="flex flex-col gap-3 pt-5 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="font-serif text-lg font-semibold tracking-tight">{title}</h2>
          <p className="mt-0.5 text-sm text-muted-foreground">{dateLabel ? `${subtitle} · ${dateLabel}` : subtitle}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {views && activeView && onView && (
            <div className="flex rounded-md border bg-muted p-0.5" role="tablist" aria-label="Calendar view">
              {views.map((view) => (
                <button
                  key={view}
                  type="button"
                  role="tab"
                  aria-selected={activeView === view}
                  onClick={() => onView(view)}
                  className={`rounded px-2.5 py-1 text-xs font-medium transition-colors ${activeView === view ? "bg-background text-bronze-dark shadow-sm" : "text-muted-foreground hover:text-foreground"}`}
                >
                  {view}
                </button>
              ))}
            </div>
          )}
          {actions}
        </div>
      </CardContent>
    </Card>
  );
}

export function AskAiButton({ label = "Ask AI", className }: { label?: string; className?: string }) {
  const setOpen = useDockStore((state) => state.setOpen);
  return (
    <Button type="button" variant="outline" className={className} onClick={() => setOpen(true)}>
      <Sparkles className="h-4 w-4" /> {label}
    </Button>
  );
}

export function CalendarLinks({ item }: { item: CalendarItem }) {
  const canAdd = item.source === "ENTRY" || !isCancelledStatus(item.status);
  return (
    <div className="flex flex-wrap gap-2">
      {item.href && (
        <Button asChild size="sm" variant="outline">
          <a href={item.href} target={item.source === "APPOINTMENT" ? "_blank" : undefined} rel="noreferrer">
            <ExternalLink className="h-4 w-4" /> Open details
          </a>
        </Button>
      )}
      {canAdd && (
        <>
          <Button asChild size="sm" variant="outline">
            <a href={googleCalendarHref(item)} target="_blank" rel="noreferrer">Add to Google Calendar</a>
          </Button>
          <Button asChild size="sm" variant="ghost">
            <a href={icsHref(item)} download={`${item.id}.ics`}>Download .ics</a>
          </Button>
        </>
      )}
    </div>
  );
}

export function CalendarEmptyState({ title, description }: { title: string; description: string }) {
  return (
    <Card className="calendar-card">
      <CardContent className="py-12 text-center">
        <CardTitle className="text-base">{title}</CardTitle>
        <CardDescription className="mx-auto mt-2 max-w-sm">{description}</CardDescription>
      </CardContent>
    </Card>
  );
}

export function CalendarChangeBanner({ marker }: { marker: string | null }) {
  if (!marker) return null;
  return <Badge className="border-bronze-light bg-bronze-100 text-bronze-dark">{marker}</Badge>;
}

export function SelectedDetail({
  item,
  actions,
  children,
}: {
  item: CalendarItem | null;
  actions?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <Card className="calendar-card h-fit xl:sticky xl:top-6">
      <CardHeader>
        <CardTitle className="text-sm">Selected entry</CardTitle>
        <CardDescription>Details for the item you choose.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        {item ? (
          <>
            <div className="flex items-start justify-between gap-2">
              <p className="font-medium leading-snug">{item.title}</p>
              <CalendarStatusBadge item={item} />
            </div>
            <ProposedTimeNotice item={item} />
            <dl className="space-y-2 text-xs">
              <div><dt className="text-muted-foreground">When</dt><dd>{formatCalendarDateTime(item.date)}</dd></div>
              {item.originalAt && item.originalAt !== item.date && (
                <div><dt className="text-muted-foreground">Original time</dt><dd>{formatCalendarDateTime(item.originalAt)}</dd></div>
              )}
              <div><dt className="text-muted-foreground">Type</dt><dd>{item.source === "ENTRY" ? kindLabel(item.kind) : "Viewing request"}</dd></div>
              {item.subtitle && <div><dt className="text-muted-foreground">With</dt><dd>{item.subtitle}</dd></div>}
              {item.phone && <div><dt className="text-muted-foreground">Phone</dt><dd>{item.phone}</dd></div>}
              {item.location && <div><dt className="text-muted-foreground">Where</dt><dd>{item.location}</dd></div>}
              {item.reason && <div><dt className="text-muted-foreground">Reason</dt><dd className="whitespace-pre-wrap">{item.reason}</dd></div>}
              {item.note && <div><dt className="text-muted-foreground">Note</dt><dd className="whitespace-pre-wrap">{item.note}</dd></div>}
              {item.responseNote && <div><dt className="text-muted-foreground">Response</dt><dd className="whitespace-pre-wrap">{item.responseNote}</dd></div>}
            </dl>
            <CalendarLinks item={item} />
            {actions}
            {children}
          </>
        ) : (
          <p className="text-sm text-muted-foreground">Choose an entry to see its details.</p>
        )}
      </CardContent>
    </Card>
  );
}
