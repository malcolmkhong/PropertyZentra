"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { formatDateTime, labelize } from "@/lib/core/format";
import { VIEWING_STATUS_BADGE } from "@/lib/core/status-badges";
import { apiErrorMessage, apiJson } from "@/lib/core/api-client";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/shared/empty-state";
import { StatusTabs } from "@/components/shared/status-tabs";
import { CalendarClock, CalendarCheck2, CalendarX2, CheckCircle2 } from "lucide-react";
import { cn } from "@/lib/core/utils";
import { RespondDialog, type RespondStatus, type RespondTarget } from "./respond-dialog";

type Appointment = {
  id: string;
  name: string;
  email: string;
  phone: string | null;
  preferredAt: Date | string;
  note: string | null;
  status: string;
  responseNote: string | null;
  userId: string | null;
  createdAt: Date | string;
  property: { id: string; slug: string; title: string };
};

const TABS = ["ALL", "REQUESTED", "SCHEDULED", "COMPLETED", "CANCELLED", "DECLINED"] as const;

export function AppointmentsManager({ appointments }: { appointments: Appointment[] }) {
  const router = useRouter();
  const [tab, setTab] = useState<(typeof TABS)[number]>("ALL");
  const [busyId, setBusyId] = useState<string | null>(null);
  const [respondTarget, setRespondTarget] = useState<RespondTarget | null>(null);
  const [, startTransition] = useTransition();

  const filtered = useMemo(
    () => (tab === "ALL" ? appointments : appointments.filter((appointment) => appointment.status === tab)),
    [appointments, tab]
  );
  const counts = useMemo(() => {
    const countByStatus: Record<string, number> = { ALL: appointments.length };
    for (const appointment of appointments) countByStatus[appointment.status] = (countByStatus[appointment.status] ?? 0) + 1;
    return countByStatus;
  }, [appointments]);

  function askStatus(appointment: Appointment, status: RespondStatus) {
    setRespondTarget({ appointment: { ...appointment, hasAccount: Boolean(appointment.userId) }, status });
  }

  /** Sends the status with the note; an empty note is left out so the earlier note is kept. */
  async function confirmStatus(note: string) {
    if (!respondTarget) return;
    const { appointment, status } = respondTarget;
    setBusyId(appointment.id);
    try {
      await apiJson(
        `/api/agent/appointments/${appointment.id}`,
        { method: "PATCH", body: JSON.stringify({ status, ...(note ? { responseNote: note } : {}) }) },
        "Could not update the viewing request."
      );
    } catch (error) {
      toast.error(apiErrorMessage(error, "Could not update the viewing request."));
      return;
    } finally {
      setBusyId(null);
    }
    setRespondTarget(null);
    toast.success(`Viewing ${labelize(status).toLowerCase()}`);
    startTransition(() => router.refresh());
  }

  return (
    <div className="flex flex-col gap-4">
      <div>
        <h2 className="font-serif text-xl font-semibold tracking-tight">Viewing requests</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Confirm, decline or complete viewing requests on your listings, with an optional note. Requesters with an account are notified automatically.
        </p>
      </div>

      <StatusTabs tabs={TABS} active={tab} onSelect={setTab} counts={counts} ariaLabel="Filter viewings by status" />

      {filtered.length === 0 ? (
        <EmptyState
          icon={CalendarClock}
          title="No viewing requests"
          description="Requests submitted from your listing pages will appear here."
        />
      ) : (
        <ul className="flex flex-col gap-3">
          {filtered.map((appointment) => (
            <li key={appointment.id} className={cn("rounded-lg border bg-card p-4", busyId === appointment.id && "opacity-60")}>
              <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="font-medium">{appointment.name}</p>
                    <Badge variant="outline" className={`text-[10px] ${VIEWING_STATUS_BADGE[appointment.status] ?? ""}`}>
                      {labelize(appointment.status)}
                    </Badge>
                  </div>
                  <p className="mt-1 text-xs text-muted-foreground">
                    {appointment.email}
                    {appointment.phone ? ` · ${appointment.phone}` : ""}
                  </p>
                  <p className="mt-1.5 text-sm">
                    <a href={`/property/${appointment.property.slug}`} target="_blank" rel="noreferrer" className="font-medium text-bronze-dark hover:underline">
                      {appointment.property.title}
                    </a>
                  </p>
                  <p className="mt-1.5 inline-flex items-center gap-1.5 text-sm font-medium">
                    <CalendarClock className="h-4 w-4 text-bronze" />
                    Preferred slot: {formatDateTime(appointment.preferredAt)}
                  </p>
                  {appointment.note && <p className="mt-1.5 max-w-prose rounded-md bg-muted px-3 py-2 text-sm text-muted-foreground">{appointment.note}</p>}
                  {appointment.responseNote && (
                    <p className="mt-1.5 max-w-prose text-xs text-muted-foreground">
                      Your note: {appointment.responseNote}
                    </p>
                  )}
                </div>
                <div className="flex shrink-0 flex-wrap gap-2">
                  {appointment.status === "REQUESTED" && (
                    <>
                      <Button size="sm" className="bg-bronze text-white hover:bg-bronze-dark" disabled={busyId === appointment.id} onClick={() => askStatus(appointment, "SCHEDULED")}>
                        <CalendarCheck2 className="mr-1.5 h-4 w-4" /> Confirm
                      </Button>
                      <Button size="sm" variant="outline" disabled={busyId === appointment.id} onClick={() => askStatus(appointment, "DECLINED")}>
                        <CalendarX2 className="mr-1.5 h-4 w-4" /> Decline
                      </Button>
                    </>
                  )}
                  {appointment.status === "SCHEDULED" && (
                    <>
                      <Button size="sm" className="bg-charcoal text-white hover:bg-charcoal-light" disabled={busyId === appointment.id} onClick={() => askStatus(appointment, "COMPLETED")}>
                        <CheckCircle2 className="mr-1.5 h-4 w-4" /> Mark completed
                      </Button>
                      <Button size="sm" variant="outline" disabled={busyId === appointment.id} onClick={() => askStatus(appointment, "CANCELLED")}>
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

      <RespondDialog
        target={respondTarget}
        pending={respondTarget !== null && busyId === respondTarget.appointment.id}
        onClose={() => setRespondTarget(null)}
        onConfirm={(note) => void confirmStatus(note)}
      />
    </div>
  );
}
