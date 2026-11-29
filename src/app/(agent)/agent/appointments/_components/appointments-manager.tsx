"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { formatDateTime, labelize } from "@/lib/format";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/shared/empty-state";
import { CalendarClock, CalendarCheck2, CalendarX2, CheckCircle2 } from "lucide-react";
import { cn } from "@/lib/utils";

type Appointment = {
  id: string;
  name: string;
  email: string;
  phone: string | null;
  preferredAt: Date | string;
  note: string | null;
  status: string;
  responseNote: string | null;
  createdAt: Date | string;
  property: { id: string; slug: string; title: string };
};

const STATUS_BADGE: Record<string, string> = {
  REQUESTED: "border-bronze-light bg-bronze-100 text-bronze-dark",
  SCHEDULED: "border-emerald-200 bg-emerald-50 text-emerald-800",
  COMPLETED: "border-transparent bg-charcoal text-white",
  CANCELLED: "border-transparent bg-muted text-muted-foreground",
  DECLINED: "border-destructive/40 bg-destructive/10 text-destructive",
};

const TABS = ["REQUESTED", "SCHEDULED", "COMPLETED", "CANCELLED", "DECLINED"] as const;

export function AppointmentsManager({ appointments }: { appointments: Appointment[] }) {
  const router = useRouter();
  const [tab, setTab] = useState<(typeof TABS)[number] | "ALL">("ALL");
  const [busyId, setBusyId] = useState<string | null>(null);
  const [, startTransition] = useTransition();

  const filtered = useMemo(() => (tab === "ALL" ? appointments : appointments.filter((a) => a.status === tab)), [appointments, tab]);
  const counts = useMemo(() => {
    const c: Record<string, number> = { ALL: appointments.length };
    for (const a of appointments) c[a.status] = (c[a.status] ?? 0) + 1;
    return c;
  }, [appointments]);

  async function setStatus(appointment: Appointment, status: string, responseNote?: string) {
    setBusyId(appointment.id);
    const res = await fetch(`/api/agent/appointments/${appointment.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status, responseNote }),
    });
    const data = await res.json().catch(() => null);
    setBusyId(null);
    if (!res.ok) {
      toast.error(data?.error || "Could not update the viewing request.");
      return;
    }
    toast.success(`Viewing ${labelize(status).toLowerCase()}`);
    startTransition(() => router.refresh());
  }

  return (
    <div className="flex flex-col gap-4">
      <div>
        <h2 className="font-serif text-xl font-semibold tracking-tight">Viewing requests</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Confirm, decline or complete viewing requests on your listings. Requesters are notified automatically.
        </p>
      </div>

      <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="Filter viewings by status">
        {(["ALL", ...TABS] as const).map((t) => (
          <button
            key={t}
            role="tab"
            aria-selected={tab === t}
            onClick={() => setTab(t)}
            className={`rounded-full border px-3 py-1 text-xs font-medium transition-colors ${
              tab === t ? "border-charcoal bg-charcoal text-white" : "border-border bg-card text-muted-foreground hover:bg-muted"
            }`}
          >
            {t === "ALL" ? "All" : labelize(t)} ({counts[t] ?? 0})
          </button>
        ))}
      </div>

      {filtered.length === 0 ? (
        <EmptyState
          icon={CalendarClock}
          title="No viewing requests"
          description="Requests submitted from your listing pages will appear here."
        />
      ) : (
        <ul className="flex flex-col gap-3">
          {filtered.map((a) => (
            <li key={a.id} className={cn("rounded-lg border bg-card p-4", busyId === a.id && "opacity-60")}>
              <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="font-medium">{a.name}</p>
                    <Badge variant="outline" className={`text-[10px] ${STATUS_BADGE[a.status] ?? ""}`}>
                      {labelize(a.status)}
                    </Badge>
                  </div>
                  <p className="mt-1 text-xs text-muted-foreground">
                    {a.email}
                    {a.phone ? ` · ${a.phone}` : ""}
                  </p>
                  <p className="mt-1.5 text-sm">
                    <a href={`/property/${a.property.slug}`} target="_blank" rel="noreferrer" className="font-medium text-bronze-dark hover:underline">
                      {a.property.title}
                    </a>
                  </p>
                  <p className="mt-1.5 inline-flex items-center gap-1.5 text-sm font-medium">
                    <CalendarClock className="h-4 w-4 text-bronze" />
                    Preferred slot: {formatDateTime(a.preferredAt)}
                  </p>
                  {a.note && <p className="mt-1.5 max-w-prose rounded-md bg-muted px-3 py-2 text-sm text-muted-foreground">{a.note}</p>}
                  {a.responseNote && (
                    <p className="mt-1.5 max-w-prose text-xs text-muted-foreground">
                      Your note: {a.responseNote}
                    </p>
                  )}
                </div>
                <div className="flex shrink-0 flex-wrap gap-2">
                  {a.status === "REQUESTED" && (
                    <>
                      <Button size="sm" className="bg-bronze text-white hover:bg-bronze-dark" disabled={busyId === a.id} onClick={() => setStatus(a, "SCHEDULED")}>
                        <CalendarCheck2 className="mr-1.5 h-4 w-4" /> Confirm
                      </Button>
                      <Button size="sm" variant="outline" disabled={busyId === a.id} onClick={() => setStatus(a, "DECLINED")}>
                        <CalendarX2 className="mr-1.5 h-4 w-4" /> Decline
                      </Button>
                    </>
                  )}
                  {a.status === "SCHEDULED" && (
                    <>
                      <Button size="sm" className="bg-charcoal text-white hover:bg-charcoal-light" disabled={busyId === a.id} onClick={() => setStatus(a, "COMPLETED")}>
                        <CheckCircle2 className="mr-1.5 h-4 w-4" /> Mark completed
                      </Button>
                      <Button size="sm" variant="outline" disabled={busyId === a.id} onClick={() => setStatus(a, "CANCELLED")}>
                        Cancel
                      </Button>
                    </>
                  )}
                </div>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
