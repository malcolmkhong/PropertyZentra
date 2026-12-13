"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Plus, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { apiErrorMessage, apiJson } from "@/lib/core/api-client";
import { REQUESTER_CANCELLABLE_STATUSES } from "@/lib/appointments/appointment-rules";
import type { CalendarItem } from "../types";
import {
  activeStatuses,
  calendarDayKey,
  formatCalendarDateTime,
  formatCalendarDay,
  formatCalendarTime,
  isCancelledStatus,
  kindLabel,
} from "../lib/calendar-utils";
import { useAiCalendarChanges } from "./use-ai-calendar-changes";
import {
  AskAiButton,
  CalendarChangeBanner,
  CalendarEmptyState,
  CalendarStatusBadge,
  CalendarToolbar,
  FilterRail,
  MiniMonth,
  ProposedTimeNotice,
  SelectedDetail,
} from "./calendar-primitives";
import { CalendarEntryDialog } from "./calendar-entry-dialog";

type Tab = "Upcoming" | "Past" | "Cancelled" | "View all";
type Filter = "ALL" | "SCHEDULED" | "REQUESTED" | "PROPOSED" | "PERSONAL";

export function MemberCalendar({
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
  const { items, marker } = useAiCalendarChanges(allItems);
  const [tab, setTab] = useState<Tab>("Upcoming");
  const [filter, setFilter] = useState<Filter>("ALL");
  const [selectedDate, setSelectedDate] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [busy, startTransition] = useTransition();

  const todayKey = calendarDayKey(today);
  const sorted = useMemo(() => [...items].sort((a, b) => a.date.localeCompare(b.date)), [items]);
  const upcoming = sorted.filter((item) => activeStatuses(item.status) && item.date.slice(0, 10) >= todayKey);
  const past = sorted.filter((item) => !activeStatuses(item.status) || item.date.slice(0, 10) < todayKey);
  const cancelled = sorted.filter((item) => isCancelledStatus(item.status));
  const base = tab === "Past" ? past : tab === "Cancelled" ? cancelled : tab === "Upcoming" ? upcoming : sorted;
  const visible = base
    .filter((item) => filter === "ALL"
      || (filter === "PERSONAL" ? item.source === "ENTRY" : item.status === filter))
    .filter((item) => !selectedDate || calendarDayKey(item.date) === selectedDate);
  const next = upcoming[0] ?? null;
  const selected = sorted.find((item) => item.id === selectedId) ?? next ?? visible[0] ?? null;
  const waiting = items.filter((item) => item.source === "APPOINTMENT" && ["REQUESTED", "PROPOSED"].includes(item.status)).length;

  async function respondToProposal(status: "SCHEDULED" | "DECLINED") {
    if (!selected || selected.source !== "APPOINTMENT" || selected.status !== "PROPOSED") return;
    const reason = status === "DECLINED" ? window.prompt("Reason for declining this proposed time?")?.trim() : undefined;
    if (status === "DECLINED" && !reason) return;
    startTransition(async () => {
      try {
        await apiJson(
          `/api/account/appointments/${selected.id}`,
          {
            method: "PATCH",
            body: JSON.stringify({
              status,
              ...(reason ? { reason } : {}),
              ...(viewerId ? { actorId: viewerId } : {}),
            }),
          },
          "Could not respond to the proposed time.",
        );
        toast.success(status === "SCHEDULED" ? "Proposed time accepted" : "Proposed time declined");
        router.refresh();
      } catch (error) {
        toast.error(apiErrorMessage(error, "Could not respond to the proposed time."));
      }
    });
  }

  async function cancelViewing() {
    if (!selected || selected.source !== "APPOINTMENT") return;
    const reason = window.prompt("Reason for cancelling this viewing?")?.trim();
    if (!reason) return;
    startTransition(async () => {
      try {
        await apiJson(
          `/api/account/appointments/${selected.id}`,
          { method: "PATCH", body: JSON.stringify({ status: "CANCELLED", reason }) },
          "Could not cancel the viewing request.",
        );
        toast.success("Viewing cancelled");
        setDeleteOpen(false);
        router.refresh();
      } catch (error) {
        toast.error(apiErrorMessage(error, "Could not cancel the viewing request."));
      }
    });
  }

  async function deleteEntry() {
    if (!selected || selected.source !== "ENTRY") return;
    startTransition(async () => {
      try {
        await apiJson(`/api/calendar/entries/${selected.id}`, { method: "DELETE" }, "Could not delete the entry.");
        toast.success("Calendar entry deleted");
        setDeleteOpen(false);
        setSelectedId(null);
        router.refresh();
      } catch (error) {
        toast.error(apiErrorMessage(error, "Could not delete the entry."));
      }
    });
  }

  return (
    <div className="space-y-4">
      <CalendarToolbar
        title="My viewing calendar"
        subtitle="Confirmed viewings, proposals and your own dates."
        dateLabel={formatCalendarDateTime(today)}
        views={["Upcoming", "Past", "Cancelled", "View all"]}
        activeView={tab}
        onView={(view) => { setTab(view as Tab); setSelectedDate(null); }}
        actions={
          <>
            <Button asChild size="sm" variant="outline"><a href="/properties">Book a viewing</a></Button>
            <Button size="sm" onClick={() => setDialogOpen(true)}><Plus className="h-4 w-4" /> Add entry</Button>
          </>
        }
      />

      <div className="grid gap-4 xl:grid-cols-[220px_minmax(0,1fr)_310px]">
        <div className="space-y-4">
          <MiniMonth anchor={new Date(today)} items={items} selectedDate={selectedDate} onSelectDate={setSelectedDate} />
          <FilterRail
            title="Your dates"
            rows={[
              { key: "SCHEDULED", label: "Confirmed", count: items.filter((item) => item.status === "SCHEDULED").length, className: "bg-emerald-600", onClick: () => setFilter("SCHEDULED") },
              { key: "PROPOSED", label: "New time proposed", count: items.filter((item) => item.status === "PROPOSED").length, className: "bg-amber-500", onClick: () => setFilter("PROPOSED") },
              { key: "REQUESTED", label: "Waiting", count: items.filter((item) => item.status === "REQUESTED").length, className: "bg-amber-700", onClick: () => setFilter("REQUESTED") },
              { key: "PERSONAL", label: "My entries", count: entries.length, className: "bg-bronze", onClick: () => setFilter("PERSONAL") },
              { key: "ALL", label: "All", count: items.length, className: "bg-muted-foreground", onClick: () => setFilter("ALL") },
            ]}
          >
            {selectedDate && <Button size="xs" variant="ghost" onClick={() => setSelectedDate(null)}>Clear date filter</Button>}
          </FilterRail>
        </div>

        <div className="space-y-4">
          {next && tab === "Upcoming" && (
            <Card className="calendar-card overflow-hidden border-bronze-light bg-bronze-50/70">
              <CardHeader className="pb-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="text-xs font-semibold uppercase tracking-[0.12em] text-bronze-dark">Next appointment</p>
                    <CardTitle className="mt-1 text-xl">{next.title}</CardTitle>
                    <CardDescription>{formatCalendarDateTime(next.date)} · {next.subtitle}</CardDescription>
                  </div>
                  <CalendarStatusBadge item={next} />
                </div>
              </CardHeader>
              <CardContent className="space-y-3">
                <ProposedTimeNotice item={next} />
                <div className="flex flex-wrap gap-2">
                  <Button size="sm" onClick={() => setSelectedId(next.id)}>View details</Button>
                  <AskAiButton label="Ask to reschedule" />
                </div>
                <CalendarChangeBanner marker={marker} />
              </CardContent>
            </Card>
          )}

          <Card className="calendar-card">
            <CardHeader>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <CardTitle>{tab === "View all" ? "All entries" : tab}</CardTitle>
                  <CardDescription>{visible.length} item{visible.length === 1 ? "" : "s"}</CardDescription>
                </div>
                <Badge variant="outline">{filter === "ALL" ? "All types" : filter.toLowerCase()}</Badge>
              </div>
            </CardHeader>
            <CardContent>
              {visible.length === 0 ? (
                <CalendarEmptyState
                  title="Nothing here yet"
                  description="Viewing requests, proposed times and personal entries will appear here."
                />
              ) : (
                <ul className="space-y-2">
                  {visible.map((item, index) => (
                    <li key={item.id} className="calendar-enter" style={{ animationDelay: `${Math.min(index, 8) * 30}ms` }}>
                      <button
                        type="button"
                        onClick={() => setSelectedId(item.id)}
                        className={`calendar-card flex w-full items-center gap-3 rounded-lg border p-3 text-left ${selected?.id === item.id ? "border-bronze-light bg-bronze-50" : "bg-card"}`}
                      >
                        <div className="flex w-12 shrink-0 flex-col items-center rounded-md bg-muted px-1 py-1.5">
                          <span className="text-sm font-semibold">{formatCalendarDay(item.date).split(" ")[1]}</span>
                          <span className="text-[10px] uppercase text-muted-foreground">{formatCalendarDay(item.date).split(" ")[2]}</span>
                        </div>
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-sm font-medium">{item.title}</p>
                          <p className="truncate text-xs text-muted-foreground">{formatCalendarTime(item.date)} · {item.subtitle}</p>
                          <ProposedTimeNotice item={item} compact />
                          {item.source === "ENTRY" && <p className="mt-1 text-[11px] uppercase tracking-wide text-bronze-dark">{kindLabel(item.kind)}</p>}
                        </div>
                        <CalendarStatusBadge item={item} />
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>

          <div className="grid gap-4 sm:grid-cols-2">
            <Card className="calendar-card">
              <CardHeader className="pb-2"><CardTitle className="text-sm">At a glance</CardTitle></CardHeader>
              <CardContent className="space-y-2 text-xs">
                <div className="flex justify-between"><span className="text-muted-foreground">Upcoming</span><strong>{upcoming.length}</strong></div>
                <div className="flex justify-between"><span className="text-muted-foreground">Confirmed</span><strong>{items.filter((item) => item.status === "SCHEDULED").length}</strong></div>
                <div className="flex justify-between"><span className="text-muted-foreground">Personal entries</span><strong>{entries.length}</strong></div>
              </CardContent>
            </Card>
            <Card className="calendar-card">
              <CardHeader className="pb-2"><CardTitle className="text-sm">Need action</CardTitle></CardHeader>
              <CardContent className="space-y-2 text-xs">
                <div className="flex justify-between"><span className="text-muted-foreground">Awaiting agent</span><strong>{waiting}</strong></div>
                <div className="flex justify-between"><span className="text-muted-foreground">New time proposed</span><strong>{items.filter((item) => item.status === "PROPOSED").length}</strong></div>
                <div className="flex justify-between"><span className="text-muted-foreground">Cancelled / declined</span><strong>{cancelled.length}</strong></div>
                <AskAiButton label="Review dates" className="mt-1 w-full" />
              </CardContent>
            </Card>
          </div>
        </div>

        <div className="space-y-4">
          <SelectedDetail
            item={selected}
            actions={
              selected?.source === "APPOINTMENT" && selected.status === "PROPOSED" ? (
                <div className="space-y-2">
                  <p className="text-xs text-muted-foreground">
                    {selected.proposedBy && selected.proposedBy !== viewerId
                      ? "The agent suggested a new time. Accept it or decline with a reason."
                      : "Your proposed time is waiting for the agent."}
                  </p>
                  {selected.proposedBy === viewerId ? (
                    <AskAiButton label="Ask AI to change proposal" className="w-full" />
                  ) : (
                    <div className="flex flex-wrap gap-2">
                      <Button size="sm" disabled={busy} onClick={() => void respondToProposal("SCHEDULED")}>Accept time</Button>
                      <Button size="sm" variant="outline" disabled={busy} onClick={() => void respondToProposal("DECLINED")}>Decline</Button>
                    </div>
                  )}
                </div>
              ) : selected?.source === "APPOINTMENT" && REQUESTER_CANCELLABLE_STATUSES.includes(selected.status) ? (
                <Button size="sm" variant="destructive" disabled={busy} onClick={() => setDeleteOpen(true)}>Cancel viewing</Button>
              ) : selected?.source === "ENTRY" ? (
                <div className="flex flex-wrap gap-2">
                  <Button size="sm" variant="outline" onClick={() => setDialogOpen(true)}>Edit entry</Button>
                  <Button size="sm" variant="destructive" disabled={busy} onClick={() => setDeleteOpen(true)}>Delete</Button>
                </div>
              ) : null
            }
          />
          <Card className="calendar-card">
            <CardHeader className="pb-2">
              <CardTitle className="flex items-center gap-2 text-sm"><Sparkles className="h-4 w-4 text-bronze" /> AI calendar</CardTitle>
              <CardDescription>Say “move my viewing to 3 pm”. Changes appear here when connected.</CardDescription>
            </CardHeader>
            <CardContent><AskAiButton label="Open PropertyZentra AI" className="w-full" /></CardContent>
          </Card>
        </div>
      </div>

      {dialogOpen && (
        <CalendarEntryDialog
          key={selected?.source === "ENTRY" ? selected.id : "new"}
          open={dialogOpen}
          onOpenChange={setDialogOpen}
          initial={selected?.source === "ENTRY" ? selected : null}
          role="member"
        />
      )}

      <ConfirmDialog
        open={deleteOpen}
        onOpenChange={setDeleteOpen}
        title={selected?.source === "ENTRY" ? "Delete this entry?" : "Cancel this viewing?"}
        description={`“${selected?.title ?? ""}” will be ${selected?.source === "ENTRY" ? "removed from your calendar" : "cancelled"}. You will be asked for a reason.`}
        confirmLabel={selected?.source === "ENTRY" ? "Delete entry" : "Cancel viewing"}
        pending={busy}
        onConfirm={() => void (selected?.source === "ENTRY" ? deleteEntry() : cancelViewing())}
      />
    </div>
  );
}
