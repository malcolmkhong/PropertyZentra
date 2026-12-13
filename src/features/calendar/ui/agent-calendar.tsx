"use client";

import { useEffect, useMemo, useState, useTransition, type DragEvent } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Plus, SlidersHorizontal, Sparkles, Undo2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { apiErrorMessage, apiJson } from "@/lib/core/api-client";
import type { CalendarItem } from "../types";
import {
  addDays,
  calendarDayKey,
  datetimeLocalToIso,
  datetimeLocalValue,
  formatCalendarDateTime,
  formatCalendarDay,
  isCancelledStatus,
  moveIsoToDay,
  startOfIsoWeek,
  statusLabel,
} from "../lib/calendar-utils";
import { useAiCalendarChanges } from "./use-ai-calendar-changes";
import {
  AskAiButton,
  CalendarChangeBanner,
  CalendarToolbar,
  FilterRail,
  MiniMonth,
  ProposedTimeNotice,
  SelectedDetail,
} from "./calendar-primitives";
import { CalendarEntryDialog } from "./calendar-entry-dialog";
import {
  AgentCalendarEventCard,
  AgentDayPanel,
  AgentDetailActions,
  AgentMonthPanel,
  AgentWeekPanel,
} from "./agent-calendar-panels";

type View = "Day" | "Week" | "Month";
type Filter = "ALL" | "REQUESTED" | "PROPOSED" | "SCHEDULED" | "OWN" | "CANCELLED";

type UndoState = { id: string; title: string } | null;

export function AgentCalendar({
  appointments,
  entries,
  today,
  viewerId,
}: {
  appointments: CalendarItem[];
  entries: CalendarItem[];
  today: string;
  viewerId?: string;
}) {
  const router = useRouter();
  const allItems = useMemo(() => [...appointments, ...entries], [appointments, entries]);
  const { items, setItems, marker } = useAiCalendarChanges(allItems);
  const [view, setView] = useState<View>("Week");
  const [filter, setFilter] = useState<Filter>("ALL");
  const [selectedDate, setSelectedDate] = useState(calendarDayKey(today));
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [filtersOpen, setFiltersOpen] = useState(true);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [busy, startTransition] = useTransition();
  const [undo, setUndo] = useState<UndoState>(null);
  const [proposalFor, setProposalFor] = useState<string | null>(null);
  const [proposalTime, setProposalTime] = useState("");
  const [draggingId, setDraggingId] = useState<string | null>(null);

  useEffect(() => {
    if (!undo) return;
    const timer = window.setTimeout(() => setUndo(null), 10_000);
    return () => window.clearTimeout(timer);
  }, [undo]);

  const sorted = useMemo(() => [...items].sort((a, b) => a.date.localeCompare(b.date)), [items]);
  const properties = useMemo(
    () => Array.from(new Set(appointments.map((item) => item.propertyTitle).filter((value): value is string => Boolean(value)))).sort(),
    [appointments],
  );
  const [property, setProperty] = useState("");
  const weekStart = startOfIsoWeek(new Date(`${selectedDate}T00:00:00+08:00`));
  const weekDays = Array.from({ length: 7 }, (_, index) => addDays(weekStart, index));

  const filtered = sorted
    .filter((item) => filter === "ALL"
      || (filter === "OWN" ? item.source === "ENTRY"
        : filter === "CANCELLED" ? isCancelledStatus(item.status)
          : item.status === filter))
    .filter((item) => !property || item.propertyTitle === property);
  const selected = sorted.find((item) => item.id === selectedId) ?? filtered[0] ?? null;
  const requested = items.filter((item) => item.status === "REQUESTED").length;
  const proposed = items.filter((item) => item.status === "PROPOSED").length;
  const scheduled = items.filter((item) => item.status === "SCHEDULED").length;
  const cancelled = items.filter((item) => isCancelledStatus(item.status)).length;
  const noShows = items.filter((item) => item.status === "NO_SHOW").length;

  function applyLocalStatus(item: CalendarItem, status: string) {
    setItems((current) => current.map((existing) => {
      if (existing.id !== item.id) return existing;
      if (status === "SCHEDULED" && existing.proposedAt) {
        return {
          ...existing,
          status,
          date: existing.proposedAt,
          originalAt: existing.originalAt ?? existing.date,
          proposedAt: null,
          proposedBy: null,
        };
      }
      return { ...existing, status };
    }));
  }

  function patchAppointment(
    item: CalendarItem,
    body: Record<string, unknown>,
    success: string,
    onSuccess?: () => void,
  ) {
    startTransition(async () => {
      try {
        await apiJson(
          `/api/agent/appointments/${item.id}`,
          { method: "PATCH", body: JSON.stringify(body) },
          "Could not update the viewing request.",
        );
        onSuccess?.();
        toast.success(success);
        router.refresh();
      } catch (error) {
        toast.error(apiErrorMessage(error, "Could not update the viewing request."));
      }
    });
  }

  function updateStatus(
    item: CalendarItem,
    status: "SCHEDULED" | "DECLINED" | "COMPLETED" | "CANCELLED",
    options?: { reason?: string; undoable?: boolean },
  ) {
    patchAppointment(
      item,
      { status, ...(options?.reason ? { reason: options.reason } : {}) },
      `Viewing ${statusLabel(status).toLowerCase()}`,
      () => {
        applyLocalStatus(item, status);
        if (options?.undoable) setUndo({ id: item.id, title: item.title });
      },
    );
  }

  function decline(item: CalendarItem) {
    const reason = window.prompt("Reason for declining this viewing?")?.trim();
    if (!reason) return;
    updateStatus(item, "DECLINED", { reason });
  }

  function cancel(item: CalendarItem) {
    const reason = window.prompt("Reason for cancelling this viewing?")?.trim();
    if (!reason) return;
    updateStatus(item, "CANCELLED", { reason });
  }

  function markNoShow(item: CalendarItem) {
    patchAppointment(item, { status: "NO_SHOW" }, "Marked as no-show", () => applyLocalStatus(item, "NO_SHOW"));
  }

  function undoConfirmation() {
    if (!undo) return;
    const item = items.find((candidate) => candidate.id === undo.id);
    if (!item) return;
    patchAppointment(
      item,
      { status: "CANCELLED", reason: "Confirmation undone by agent" },
      "Confirmation undone — booking cancelled",
      () => {
        applyLocalStatus(item, "CANCELLED");
        setUndo(null);
      },
    );
  }

  function startProposal(item: CalendarItem) {
    setProposalFor(item.id);
    setProposalTime(datetimeLocalValue(item.proposedAt ?? item.date));
  }

  function submitProposal(item: CalendarItem) {
    if (!proposalTime) return;
    const reason = window.prompt("Reason for proposing this new time?")?.trim();
    if (!reason) return;
    const proposedAt = datetimeLocalToIso(proposalTime);
    patchAppointment(
      item,
      { status: "PROPOSED", proposedAt, reason },
      "New time proposed to the member",
      () => {
        setItems((current) => current.map((existing) => existing.id === item.id
          ? {
              ...existing,
              status: "PROPOSED",
              date: proposedAt,
              proposedAt,
              proposedBy: viewerId ?? "AGENT",
              reason,
              originalAt: existing.originalAt ?? existing.date,
            }
          : existing));
        setProposalFor(null);
      },
    );
  }

  function startDrag(event: DragEvent<HTMLElement>, item: CalendarItem) {
    if (item.source !== "APPOINTMENT" || item.kind !== "VIEWING") return;
    event.dataTransfer.setData("text/plain", item.id);
    event.dataTransfer.effectAllowed = "move";
    setDraggingId(item.id);
  }

  function allowDrop(event: DragEvent<HTMLElement>) {
    event.preventDefault();
    event.dataTransfer.dropEffect = "move";
  }

  function dropOnDay(event: DragEvent<HTMLElement>, dayKey: string) {
    event.preventDefault();
    setDraggingId(null);
    const id = event.dataTransfer.getData("text/plain");
    const item = items.find((candidate) => candidate.id === id);
    if (!item || item.source !== "APPOINTMENT" || item.kind !== "VIEWING") return;
    if (isCancelledStatus(item.status) || item.status === "NO_SHOW" || item.status === "COMPLETED") {
      toast.error("Only active viewings can be moved.");
      return;
    }
    const proposedAt = moveIsoToDay(item.proposedAt ?? item.originalAt ?? item.date, dayKey);
    const reason = "Moved in calendar";
    patchAppointment(
      item,
      { status: "PROPOSED", proposedAt, reason },
      "Moved — new time proposed to the member",
      () => {
        setItems((current) => current.map((existing) => existing.id === item.id
          ? {
              ...existing,
              status: "PROPOSED",
              date: proposedAt,
              proposedAt,
              proposedBy: viewerId ?? "AGENT",
              reason,
              originalAt: existing.originalAt ?? existing.date,
            }
          : existing));
      },
    );
  }

  async function deleteEntry() {
    if (!selected || selected.source !== "ENTRY") return;
    startTransition(async () => {
      try {
        await apiJson(`/api/calendar/entries/${selected.id}`, { method: "DELETE" }, "Could not delete the entry.");
        toast.success("Calendar entry deleted");
        setDeleteOpen(false);
        router.refresh();
      } catch (error) {
        toast.error(apiErrorMessage(error, "Could not delete the entry."));
      }
    });
  }

  function itemsForDay(day: Date) {
    const key = calendarDayKey(day);
    return filtered.filter((item) => calendarDayKey(item.date) === key);
  }

  function renderEventCard(item: CalendarItem, compact = false) {
    return (
      <AgentCalendarEventCard
        key={item.id}
        item={item}
        selectedId={selected?.id ?? null}
        draggingId={draggingId}
        compact={compact}
        onSelect={setSelectedId}
        onDragStart={startDrag}
        onDragEnd={() => setDraggingId(null)}
      />
    );
  }

  const dayDate = new Date(`${selectedDate}T00:00:00+08:00`);
  const waitingItems = items.filter((item) => item.source === "APPOINTMENT" && ["REQUESTED", "PROPOSED"].includes(item.status));

  return (
    <div className="space-y-4">
      <CalendarToolbar
        title="Work calendar"
        subtitle="Viewings, proposals and your own entries in one workspace."
        dateLabel={view === "Week"
          ? `${formatCalendarDay(weekDays[0])} – ${formatCalendarDay(weekDays[6])} · Malaysia time`
          : formatCalendarDay(dayDate)}
        views={["Day", "Week", "Month"]}
        activeView={view}
        onView={(next) => setView(next as View)}
        actions={
          <>
            <Button size="sm" variant="outline" onClick={() => setFiltersOpen((open) => !open)}>
              <SlidersHorizontal className="h-4 w-4" /> Filter
            </Button>
            <Button size="sm" onClick={() => setDialogOpen(true)}><Plus className="h-4 w-4" /> New entry</Button>
          </>
        }
      />

      {undo && (
        <Card className="calendar-card border-amber-300 bg-amber-50/80">
          <CardContent className="flex flex-wrap items-center justify-between gap-3 py-3">
            <p className="text-xs text-amber-900">
              <strong>{undo.title}</strong> confirmed. Undo within 10 seconds cancels the booking.
            </p>
            <Button size="sm" variant="outline" onClick={undoConfirmation}><Undo2 className="h-4 w-4" /> Undo confirm</Button>
          </CardContent>
        </Card>
      )}

      <div className="grid gap-4 xl:grid-cols-[210px_minmax(0,1fr)_290px]">
        {filtersOpen && (
          <div className="space-y-4">
            <MiniMonth anchor={dayDate} items={items} selectedDate={selectedDate} onSelectDate={setSelectedDate} />
            <FilterRail
              title="Views"
              rows={[
                { key: "REQUESTED", label: "Member requests", count: requested, className: "bg-amber-500", onClick: () => setFilter("REQUESTED") },
                { key: "PROPOSED", label: "Time proposals", count: proposed, className: "bg-amber-700", onClick: () => setFilter("PROPOSED") },
                { key: "SCHEDULED", label: "Confirmed bookings", count: scheduled, className: "bg-emerald-600", onClick: () => setFilter("SCHEDULED") },
                { key: "OWN", label: "My entries", count: entries.length, className: "bg-sky-600", onClick: () => setFilter("OWN") },
                { key: "CANCELLED", label: "Cancelled", count: cancelled, className: "bg-muted-foreground", onClick: () => setFilter("CANCELLED") },
                { key: "ALL", label: "All", count: items.length, className: "bg-bronze", onClick: () => setFilter("ALL") },
              ]}
            />
            <Card className="calendar-card">
              <CardHeader className="pb-2">
                <div className="flex items-center justify-between">
                  <CardTitle className="text-sm">Waiting for you</CardTitle>
                  <Badge variant="outline">{waitingItems.length}</Badge>
                </div>
              </CardHeader>
              <CardContent className="space-y-2">
                {waitingItems.length === 0 ? (
                  <p className="text-xs text-muted-foreground">Queue is clear.</p>
                ) : waitingItems.slice(0, 5).map((item) => (
                  <div key={item.id} className="rounded-md border bg-card p-2">
                    <button type="button" onClick={() => setSelectedId(item.id)} className="block w-full text-left">
                      <p className="truncate text-xs font-medium">{item.title}</p>
                      <p className="truncate text-[11px] text-muted-foreground">{formatCalendarDateTime(item.date)}</p>
                    </button>
                    <ProposedTimeNotice item={item} compact />
                    {item.status === "REQUESTED" && (
                      <div className="mt-1.5 flex gap-1.5">
                        <Button size="xs" onClick={() => updateStatus(item, "SCHEDULED", { undoable: true })}>Confirm</Button>
                        <Button size="xs" variant="outline" onClick={() => decline(item)}>Decline</Button>
                      </div>
                    )}
                  </div>
                ))}
                <p className="text-[11px] text-muted-foreground">No-shows: {noShows}</p>
              </CardContent>
            </Card>
          </div>
        )}

        <div className="min-w-0 space-y-4">
          <Card className="calendar-card">
            <CardContent className="flex flex-col gap-3 pt-5 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex flex-wrap gap-2">
                <select
                  value={property}
                  onChange={(event) => setProperty(event.target.value)}
                  className="rounded-md border bg-background px-3 py-2 text-xs"
                  aria-label="Filter by property"
                >
                  <option value="">All properties</option>
                  {properties.map((value) => <option key={value} value={value}>{value}</option>)}
                </select>
                {filter !== "ALL" && <Button size="xs" variant="ghost" onClick={() => setFilter("ALL")}>Clear filter</Button>}
              </div>
              <CalendarChangeBanner marker={marker} />
            </CardContent>
          </Card>

          {view === "Week" && (
            <AgentWeekPanel
              weekDays={weekDays}
              today={today}
              itemsForDay={itemsForDay}
              renderItem={renderEventCard}
              allowDrop={allowDrop}
              dropOnDay={dropOnDay}
            />
          )}

          {view === "Day" && (
            <AgentDayPanel
              dayDate={dayDate}
              selectedDate={selectedDate}
              itemsForDay={itemsForDay}
              renderItem={renderEventCard}
              allowDrop={allowDrop}
              dropOnDay={dropOnDay}
            />
          )}

          {view === "Month" && (
            <AgentMonthPanel dayDate={dayDate} filtered={filtered} renderItem={renderEventCard} />
          )}
        </div>

        <div className="space-y-4">
          <Card className="calendar-card">
            <CardHeader className="pb-2">
              <CardTitle className="flex items-center gap-2 text-sm"><Sparkles className="h-4 w-4 text-bronze" /> AI control</CardTitle>
              <CardDescription>Agents can ask PropertyZentra to work on the calendar. Changes appear here when connected.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-2">
              {marker && <CalendarChangeBanner marker={marker} />}
              <AskAiButton label="Ask AI to change calendar" className="w-full" />
            </CardContent>
          </Card>

          <SelectedDetail
            item={selected}
            actions={
              <AgentDetailActions
                selected={selected}
                viewerId={viewerId}
                busy={busy}
                proposalFor={proposalFor}
                proposalTime={proposalTime}
                onProposalTime={setProposalTime}
                onConfirm={(item) => updateStatus(item, "SCHEDULED", { undoable: true })}
                onDecline={decline}
                onAccept={(item) => updateStatus(item, "SCHEDULED")}
                onStartProposal={startProposal}
                onSubmitProposal={submitProposal}
                onCloseProposal={() => setProposalFor(null)}
                onComplete={(item) => updateStatus(item, "COMPLETED")}
                onNoShow={markNoShow}
                onCancel={cancel}
                onEditEntry={() => setDialogOpen(true)}
                onDeleteEntry={() => setDeleteOpen(true)}
              />
            }
          />
        </div>
      </div>

      {dialogOpen && (
        <CalendarEntryDialog
          key={selected?.source === "ENTRY" ? selected.id : "new"}
          open={dialogOpen}
          onOpenChange={setDialogOpen}
          initial={selected?.source === "ENTRY" ? selected : null}
          role="agent"
        />
      )}
      <ConfirmDialog
        open={deleteOpen}
        onOpenChange={setDeleteOpen}
        title="Delete this entry?"
        description={`“${selected?.title ?? ""}” will be removed from your calendar.`}
        confirmLabel="Delete entry"
        pending={busy}
        onConfirm={() => void deleteEntry()}
      />
    </div>
  );
}
