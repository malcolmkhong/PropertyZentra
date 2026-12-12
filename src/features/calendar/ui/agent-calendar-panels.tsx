"use client";

import type { DragEvent, ReactNode } from "react";
import { CalendarCheck2, CalendarX2, CheckCircle2, Clock3, UserRoundX } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import type { CalendarItem } from "../types";
import {
  calendarDayKey,
  formatCalendarDay,
  formatCalendarMonth,
  formatCalendarTime,
  isCancelledStatus,
  kindLabel,
} from "../lib/calendar-utils";
import { AskAiButton, CalendarEmptyState, CalendarStatusBadge, ProposedTimeNotice } from "./calendar-primitives";

type DropHandlers = {
  allowDrop: (event: DragEvent<HTMLElement>) => void;
  dropOnDay: (event: DragEvent<HTMLElement>, dayKey: string) => void;
};

export function AgentCalendarEventCard({
  item,
  selectedId,
  draggingId,
  compact = false,
  onSelect,
  onDragStart,
  onDragEnd,
}: {
  item: CalendarItem;
  selectedId: string | null;
  draggingId: string | null;
  compact?: boolean;
  onSelect: (id: string) => void;
  onDragStart: (event: DragEvent<HTMLElement>, item: CalendarItem) => void;
  onDragEnd: () => void;
}) {
  const canDrag = item.source === "APPOINTMENT" && item.kind === "VIEWING" && !isCancelledStatus(item.status) && item.status !== "COMPLETED" && item.status !== "NO_SHOW";
  return (
    <button
      type="button"
      draggable={canDrag}
      onDragStart={(event) => onDragStart(event, item)}
      onDragEnd={onDragEnd}
      onClick={() => onSelect(item.id)}
      className={`calendar-card w-full rounded-md border p-2 text-left ${compact ? "text-[11px]" : ""} ${selectedId === item.id ? "border-bronze-light bg-bronze-50" : "bg-card"} ${draggingId === item.id ? "opacity-60" : ""} ${canDrag ? "cursor-grab active:cursor-grabbing" : ""}`}
    >
      <div className="flex items-center justify-between gap-2">
        <p className="font-medium text-muted-foreground">{formatCalendarTime(item.date)}</p>
        <CalendarStatusBadge item={item} />
      </div>
      <p className={`mt-0.5 line-clamp-2 font-medium ${compact ? "text-xs" : "text-sm"}`}>{item.title}</p>
      {!compact && <p className="truncate text-[11px] text-muted-foreground">{item.subtitle}</p>}
      <ProposedTimeNotice item={item} compact />
      {item.source === "ENTRY" && <p className="mt-1 text-[10px] uppercase tracking-wide text-bronze-dark">{kindLabel(item.kind)}</p>}
    </button>
  );
}

type RenderItem = (item: CalendarItem, compact?: boolean) => ReactNode;

export function AgentWeekPanel({
  weekDays,
  today,
  itemsForDay,
  renderItem,
  ...drop
}: DropHandlers & {
  weekDays: Date[];
  today: string;
  itemsForDay: (day: Date) => CalendarItem[];
  renderItem: RenderItem;
}) {
  return (
    <div className="overflow-x-auto pb-2 scrollbar-thin">
      <div className="grid min-w-[980px] grid-cols-7 gap-2">
      {weekDays.map((day) => {
        const key = calendarDayKey(day);
        const dayItems = itemsForDay(day);
        return (
          <Card
            key={key}
            className={`calendar-card min-h-[220px] ${key === calendarDayKey(today) ? "border-bronze-light" : ""}`}
            onDragOver={drop.allowDrop}
            onDrop={(event) => drop.dropOnDay(event, key)}
          >
            <CardHeader className="border-b px-3 pb-2">
              <CardTitle className="text-xs">{formatCalendarDay(day)}</CardTitle>
              <CardDescription>{dayItems.length} item{dayItems.length === 1 ? "" : "s"}</CardDescription>
            </CardHeader>
            <CardContent className="space-y-2 px-3 pt-3">
              {dayItems.length === 0 ? (
                <p className="text-[11px] text-muted-foreground">Drop here</p>
              ) : dayItems.map((item) => renderItem(item, true))}
            </CardContent>
          </Card>
        );
      })}
      </div>
    </div>
  );
}

export function AgentDayPanel({
  dayDate,
  selectedDate,
  itemsForDay,
  renderItem,
  ...drop
}: DropHandlers & {
  dayDate: Date;
  selectedDate: string;
  itemsForDay: (day: Date) => CalendarItem[];
  renderItem: RenderItem;
}) {
  const dayItems = itemsForDay(dayDate);
  return (
    <Card className="calendar-card" onDragOver={drop.allowDrop} onDrop={(event) => drop.dropOnDay(event, selectedDate)}>
      <CardHeader>
        <CardTitle>{formatCalendarDay(dayDate)}</CardTitle>
        <CardDescription>{dayItems.length} entries · drop a card here to propose a move</CardDescription>
      </CardHeader>
      <CardContent className="space-y-2">
        {dayItems.map((item) => renderItem(item))}
        {dayItems.length === 0 && (
          <CalendarEmptyState title="No entries this day" description="Choose another date or add your own entry." />
        )}
      </CardContent>
    </Card>
  );
}

export function AgentMonthPanel({
  dayDate,
  filtered,
  renderItem,
}: {
  dayDate: Date;
  filtered: CalendarItem[];
  renderItem: RenderItem;
}) {
  return (
    <Card className="calendar-card">
      <CardHeader>
        <CardTitle>{formatCalendarMonth(dayDate)}</CardTitle>
        <CardDescription>{filtered.length} matching entries</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {Array.from(new Set(filtered.map((item) => item.date.slice(0, 7)))).map((monthKey) => (
          <div key={monthKey}>
            <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">{formatCalendarMonth(new Date(`${monthKey}-01T00:00:00+08:00`))}</p>
            <div className="space-y-2">
              {filtered.filter((item) => item.date.startsWith(monthKey)).map((item) => renderItem(item))}
            </div>
          </div>
        ))}
        {filtered.length === 0 && <CalendarEmptyState title="No matching entries" description="Change the filters or add a new entry." />}
      </CardContent>
    </Card>
  );
}

export function AgentDetailActions({
  selected,
  viewerId,
  busy,
  proposalFor,
  proposalTime,
  onProposalTime,
  onConfirm,
  onDecline,
  onAccept,
  onStartProposal,
  onSubmitProposal,
  onCloseProposal,
  onComplete,
  onNoShow,
  onCancel,
  onEditEntry,
  onDeleteEntry,
}: {
  selected: CalendarItem | null;
  viewerId?: string;
  busy: boolean;
  proposalFor: string | null;
  proposalTime: string;
  onProposalTime: (value: string) => void;
  onConfirm: (item: CalendarItem) => void;
  onDecline: (item: CalendarItem) => void;
  onAccept: (item: CalendarItem) => void;
  onStartProposal: (item: CalendarItem) => void;
  onSubmitProposal: (item: CalendarItem) => void;
  onCloseProposal: () => void;
  onComplete: (item: CalendarItem) => void;
  onNoShow: (item: CalendarItem) => void;
  onCancel: (item: CalendarItem) => void;
  onEditEntry: () => void;
  onDeleteEntry: () => void;
}) {
  if (!selected) return null;

  if (selected.source === "APPOINTMENT") {
    return (
      <div className="space-y-2">
        {selected.status === "REQUESTED" && (
          <div className="flex flex-wrap gap-2">
            <Button size="sm" disabled={busy} onClick={() => onConfirm(selected)}>
              <CalendarCheck2 className="h-4 w-4" /> Confirm
            </Button>
            <Button size="sm" variant="outline" disabled={busy} onClick={() => onDecline(selected)}>
              <CalendarX2 className="h-4 w-4" /> Decline
            </Button>
            <Button size="sm" variant="ghost" disabled={busy} onClick={() => onStartProposal(selected)}>Propose time</Button>
          </div>
        )}
        {selected.status === "PROPOSED" && (
          selected.proposedBy === viewerId ? (
            <p className="text-xs text-muted-foreground">Waiting for the member to answer your proposal.</p>
          ) : (
            <div className="flex flex-wrap gap-2">
              <Button size="sm" disabled={busy} onClick={() => onAccept(selected)}>Accept time</Button>
              <Button size="sm" variant="outline" disabled={busy} onClick={() => onDecline(selected)}>Reject time</Button>
            </div>
          )
        )}
        {selected.status === "SCHEDULED" && (
          <div className="flex flex-wrap gap-2">
            <Button size="sm" disabled={busy} onClick={() => onComplete(selected)}>
              <CheckCircle2 className="h-4 w-4" /> Complete
            </Button>
            <Button size="sm" variant="outline" disabled={busy} onClick={() => onNoShow(selected)}>
              <UserRoundX className="h-4 w-4" /> No-show
            </Button>
            <Button size="sm" variant="ghost" disabled={busy} onClick={() => onStartProposal(selected)}>
              <Clock3 className="h-4 w-4" /> Propose time
            </Button>
            <Button size="sm" variant="outline" disabled={busy} onClick={() => onCancel(selected)}>Cancel</Button>
          </div>
        )}
        {proposalFor === selected.id && (
          <div className="space-y-2 rounded-md border border-bronze-light bg-bronze-50/60 p-2">
            <label className="text-[11px] font-medium text-bronze-dark" htmlFor="proposal-time">Proposed time (Malaysia time)</label>
            <Input
              id="proposal-time"
              type="datetime-local"
              value={proposalTime}
              onChange={(event) => onProposalTime(event.target.value)}
            />
            <div className="flex gap-2">
              <Button size="sm" disabled={busy || !proposalTime} onClick={() => onSubmitProposal(selected)}>Send proposal</Button>
              <Button size="sm" variant="ghost" onClick={onCloseProposal}>Close</Button>
            </div>
          </div>
        )}
        <AskAiButton label="Ask AI to move" />
      </div>
    );
  }

  return (
    <div className="flex flex-wrap gap-2">
      <Button size="sm" variant="outline" onClick={onEditEntry}>Edit entry</Button>
      <Button size="sm" variant="destructive" disabled={busy} onClick={onDeleteEntry}>Delete</Button>
    </div>
  );
}
