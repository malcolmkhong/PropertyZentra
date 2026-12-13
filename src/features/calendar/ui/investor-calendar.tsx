"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { ArrowUpRight, Plus, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { apiErrorMessage, apiJson } from "@/lib/core/api-client";
import { REQUESTER_CANCELLABLE_STATUSES } from "@/lib/appointments/appointment-rules";
import type { CalendarItem } from "../types";
import {
  activeStatuses,
  calendarDayKey,
  formatCalendarDateTime,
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
type Filter = "ALL" | "VIEWING" | "MILESTONE" | "PROPOSED" | "WAITING";

export function InvestorCalendar({
  appointments,
  entries,
  watchlist,
  today,
  viewerId,
}: {
  appointments: CalendarItem[];
  entries: CalendarItem[];
  watchlist: string[];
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
  const next = upcoming[0] ?? null;
  const milestones = sorted.filter((item) => item.kind === "MILESTONE");
  const proposed = sorted.filter((item) => item.status === "PROPOSED");
  const waiting = sorted.filter((item) => item.source === "APPOINTMENT" && ["REQUESTED", "PROPOSED"].includes(item.status));
  const monthsWithItems = new Set(sorted.map((item) => item.date.slice(0, 7))).size;

  const tabBase = tab === "Past" ? past : tab === "Cancelled" ? cancelled : tab === "Upcoming" ? upcoming : sorted;
  const visible = tabBase
    .filter((item) => filter === "ALL"
      || (filter === "WAITING" ? ["REQUESTED", "PROPOSED"].includes(item.status)
        : filter === "PROPOSED" ? item.status === "PROPOSED"
          : filter === "VIEWING" ? item.source === "APPOINTMENT"
            : item.kind === "MILESTONE"))
    .filter((item) => !selectedDate || calendarDayKey(item.date) === selectedDate);
  const selected = sorted.find((item) => item.id === selectedId) ?? next ?? visible[0] ?? null;

  async function respondToProposal(status: "SCHEDULED" | "DECLINED") {
    if (!selected || selected.source !== "APPOINTMENT" || selected.status !== "PROPOSED") return;
    const reason = status === "DECLINED" ? window.prompt("Reason for declining this proposed time?")?.trim() : undefined;
    if (status === "DECLINED" && !reason) return;
    startTransition(async () => {
      try {
        await apiJson(
          `/api/account/appointments/${selected.id}`,
          { method: "PATCH", body: JSON.stringify({ status, ...(reason ? { reason } : {}) }) },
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
        await apiJson(`/api/calendar/entries/${selected.id}`, { method: "DELETE" }, "Could not delete the milestone.");
        toast.success("Milestone removed");
        setDeleteOpen(false);
        router.refresh();
      } catch (error) {
        toast.error(apiErrorMessage(error, "Could not delete the milestone."));
      }
    });
  }

  return (
    <div className="space-y-4">
      <Card className="overflow-hidden border-bronze-light bg-gradient-to-br from-charcoal via-charcoal-light to-charcoal text-white">
        <CardHeader>
          <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.14em] text-bronze-light">Investor calendar</p>
              <CardTitle className="mt-1 text-2xl text-white">Your property investment timeline</CardTitle>
              <CardDescription className="text-white/70">
                Viewings, proposed times, milestones and important dates in one premium view.
              </CardDescription>
            </div>
            <Button size="sm" className="bg-bronze text-white hover:bg-bronze-dark" onClick={() => setDialogOpen(true)}>
              <Plus className="h-4 w-4" /> Add milestone
            </Button>
          </div>
        </CardHeader>
        <CardContent>
          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
            {[
              { label: "Viewings", value: appointments.length },
              { label: "Confirmed", value: items.filter((item) => item.status === "SCHEDULED").length },
              { label: "Areas tracked", value: watchlist.length },
              { label: "Milestones", value: milestones.length },
            ].map((metric) => (
              <div key={metric.label} className="rounded-lg border border-white/10 bg-white/5 p-3">
                <p className="text-xl font-semibold">{metric.value}</p>
                <p className="text-xs text-white/65">{metric.label}</p>
              </div>
            ))}
          </div>
        </CardContent>
      </Card>

      <CalendarToolbar
        title="Investment agenda"
        subtitle="Track what is confirmed, proposed and complete."
        dateLabel={formatCalendarDateTime(today)}
        views={["Upcoming", "Past", "Cancelled", "View all"]}
        activeView={tab}
        onView={(view) => { setTab(view as Tab); setSelectedDate(null); }}
        actions={
          <>
            <Button asChild size="sm" variant="outline"><a href="/properties">Book a viewing</a></Button>
            <AskAiButton label="Ask AI" />
          </>
        }
      />

      <div className="grid gap-4 xl:grid-cols-[220px_minmax(0,1fr)_300px]">
        <div className="space-y-4">
          <MiniMonth anchor={new Date(today)} items={items} selectedDate={selectedDate} onSelectDate={setSelectedDate} />
          <FilterRail
            title="Investment filters"
            rows={[
              { key: "ALL", label: "All entries", count: items.length, className: "bg-bronze", onClick: () => setFilter("ALL") },
              { key: "VIEWING", label: "Viewings", count: appointments.length, className: "bg-emerald-600", onClick: () => setFilter("VIEWING") },
              { key: "PROPOSED", label: "New times", count: proposed.length, className: "bg-amber-500", onClick: () => setFilter("PROPOSED") },
              { key: "MILESTONE", label: "Milestones", count: milestones.length, className: "bg-amber-700", onClick: () => setFilter("MILESTONE") },
              { key: "WAITING", label: "Waiting", count: waiting.length, className: "bg-muted-foreground", onClick: () => setFilter("WAITING") },
            ]}
          >
            {selectedDate && <Button size="xs" variant="ghost" onClick={() => setSelectedDate(null)}>Clear date</Button>}
          </FilterRail>
          <Card className="calendar-card">
            <CardHeader className="pb-2"><CardTitle className="text-sm">Watchlist hints</CardTitle></CardHeader>
            <CardContent>
              {watchlist.length === 0 ? (
                <p className="text-xs text-muted-foreground">Save a search to track an area here.</p>
              ) : (
                <ul className="space-y-1.5 text-xs">
                  {watchlist.slice(0, 6).map((name) => (
                    <li key={name} className="flex items-center gap-1.5"><ArrowUpRight className="h-3 w-3 text-bronze" /> {name}</li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>
        </div>

        <div className="space-y-4">
          {next && tab === "Upcoming" && (
            <Card className="calendar-card border-bronze-light bg-bronze-50/70">
              <CardHeader className="pb-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="text-xs font-semibold uppercase tracking-[0.12em] text-bronze-dark">Next appointment</p>
                    <CardTitle className="mt-1 text-lg">{next.title}</CardTitle>
                    <CardDescription>{formatCalendarDateTime(next.date)} · {next.subtitle}</CardDescription>
                  </div>
                  <CalendarStatusBadge item={next} />
                </div>
              </CardHeader>
              <CardContent className="space-y-3">
                <ProposedTimeNotice item={next} />
                <Button size="sm" onClick={() => setSelectedId(next.id)}>View details</Button>
              </CardContent>
            </Card>
          )}

          <Card className="calendar-card">
            <CardHeader>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <CardTitle>Investment timeline</CardTitle>
                  <CardDescription>{visible.length} entries across {monthsWithItems} month{monthsWithItems === 1 ? "" : "s"}</CardDescription>
                </div>
                <CalendarChangeBanner marker={marker} />
              </div>
            </CardHeader>
            <CardContent>
              {visible.length === 0 ? (
                <CalendarEmptyState title="No matching entries" description="Add a milestone or choose another filter." />
              ) : (
                <ol className="relative space-y-3 border-l border-bronze-light pl-4">
                  {visible.map((item, index) => (
                    <li key={item.id} className="calendar-enter relative" style={{ animationDelay: `${Math.min(index, 8) * 30}ms` }}>
                      <span className="absolute -left-[21px] top-4 h-2.5 w-2.5 rounded-full border-2 border-background bg-bronze" />
                      <button
                        type="button"
                        onClick={() => setSelectedId(item.id)}
                        className={`calendar-card w-full rounded-lg border p-3 text-left ${selected?.id === item.id ? "border-bronze-light bg-bronze-50" : "bg-card"}`}
                      >
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <div>
                            <p className="text-sm font-medium">{item.title}</p>
                            <p className="text-xs text-muted-foreground">{formatCalendarDateTime(item.date)} · {item.subtitle}</p>
                            <ProposedTimeNotice item={item} compact />
                          </div>
                          <CalendarStatusBadge item={item} />
                        </div>
                        {item.source === "ENTRY" && <p className="mt-2 text-[11px] uppercase tracking-wide text-bronze-dark">{kindLabel(item.kind)}</p>}
                      </button>
                    </li>
                  ))}
                </ol>
              )}
            </CardContent>
          </Card>

          <Card className="calendar-card">
            <CardHeader className="pb-2">
              <CardTitle className="flex items-center gap-2 text-sm"><Sparkles className="h-4 w-4 text-bronze" /> AI insight</CardTitle>
              <CardDescription>Based only on your calendar and saved searches.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-3 text-xs">
              <p>
                {proposed.length > 0
                  ? `${proposed.length} viewing time${proposed.length === 1 ? "" : "s"} need your response.`
                  : waiting.length > 0
                    ? `${waiting.length} viewing${waiting.length === 1 ? "" : "s"} still waiting for an agent reply.`
                    : "No viewings are waiting for a reply."}
              </p>
              {watchlist.length > 0 && <p>Tracked searches: {watchlist.slice(0, 5).join(", ")}.</p>}
              <AskAiButton label="Review dates" />
            </CardContent>
          </Card>
        </div>

        <div className="space-y-4">
          <SelectedDetail
            item={selected}
            actions={
              selected?.source === "APPOINTMENT" && selected.status === "PROPOSED" ? (
                selected.proposedBy === viewerId ? (
                  <AskAiButton label="Ask AI to change proposal" className="w-full" />
                ) : (
                  <div className="flex flex-wrap gap-2">
                    <Button size="sm" disabled={busy} onClick={() => void respondToProposal("SCHEDULED")}>Accept time</Button>
                    <Button size="sm" variant="outline" disabled={busy} onClick={() => void respondToProposal("DECLINED")}>Decline</Button>
                  </div>
                )
              ) : selected?.source === "APPOINTMENT" && REQUESTER_CANCELLABLE_STATUSES.includes(selected.status) ? (
                <Button size="sm" variant="destructive" disabled={busy} onClick={() => setDeleteOpen(true)}>Cancel viewing</Button>
              ) : selected?.source === "ENTRY" ? (
                <div className="flex flex-wrap gap-2">
                  <Button size="sm" variant="outline" onClick={() => setDialogOpen(true)}>Edit milestone</Button>
                  <Button size="sm" variant="destructive" disabled={busy} onClick={() => setDeleteOpen(true)}>Delete</Button>
                </div>
              ) : null
            }
          />
          <Card className="calendar-card">
            <CardHeader className="pb-2">
              <CardTitle className="text-sm">Visible AI update</CardTitle>
              <CardDescription>Calendar changes appear here as well as in chat.</CardDescription>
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
          role="investor"
        />
      )}
      <ConfirmDialog
        open={deleteOpen}
        onOpenChange={setDeleteOpen}
        title={selected?.source === "ENTRY" ? "Delete this milestone?" : "Cancel this viewing?"}
        description={`“${selected?.title ?? ""}” will be ${selected?.source === "ENTRY" ? "removed" : "cancelled"}. You will be asked for a reason.`}
        confirmLabel={selected?.source === "ENTRY" ? "Delete" : "Cancel viewing"}
        pending={busy}
        onConfirm={() => void (selected?.source === "ENTRY" ? deleteEntry() : cancelViewing())}
      />
    </div>
  );
}
