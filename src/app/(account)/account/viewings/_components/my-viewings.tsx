"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { formatDateTime, labelize } from "@/lib/core/format";
import { VIEWING_STATUS_BADGE } from "@/lib/core/status-badges";
import { REQUESTER_CANCELLABLE_STATUSES, REQUESTER_CANCEL_NOTE } from "@/lib/appointments/appointment-rules";
import { apiErrorMessage, apiJson } from "@/lib/core/api-client";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { EmptyState } from "@/components/shared/empty-state";
import { CalendarClock, CalendarX2 } from "lucide-react";

type Appointment = {
  id: string;
  preferredAt: Date | string;
  note: string | null;
  status: string;
  responseNote: string | null;
  createdAt: Date | string;
  property: { id: string; slug: string; title: string };
  agent: { id: string; name: string; agency: string | null } | null;
};

const STATUS_HINT: Record<string, string> = {
  REQUESTED: "Waiting for the agent to confirm your preferred slot.",
  SCHEDULED: "Confirmed — the agent will meet you at the property.",
  COMPLETED: "This viewing has taken place.",
  DECLINED: "The agent could not accommodate this request.",
};

/** The agent's note, unless it is the note stored when the requester cancelled. */
function agentNoteOf(appointment: Appointment): string | null {
  return appointment.responseNote && appointment.responseNote !== REQUESTER_CANCEL_NOTE ? appointment.responseNote : null;
}

function statusHintOf(appointment: Appointment): string | undefined {
  if (appointment.status !== "CANCELLED") return STATUS_HINT[appointment.status];
  return appointment.responseNote === REQUESTER_CANCEL_NOTE ? "You cancelled this viewing request." : "The agent cancelled this viewing.";
}

export function MyViewings({ appointments }: { appointments: Appointment[] }) {
  const router = useRouter();
  const [cancelTarget, setCancelTarget] = useState<Appointment | null>(null);
  const [refreshing, startTransition] = useTransition();

  async function handleCancel() {
    if (!cancelTarget) return;
    try {
      await apiJson(
        `/api/account/appointments/${cancelTarget.id}`,
        { method: "PATCH", body: JSON.stringify({ status: "CANCELLED" }) },
        "Could not cancel the viewing request."
      );
    } catch (error) {
      toast.error(apiErrorMessage(error, "Could not cancel the viewing request."));
      return;
    } finally {
      setCancelTarget(null);
    }
    toast.success("Viewing request cancelled");
    startTransition(() => router.refresh());
  }

  if (appointments.length === 0) {
    return (
      <EmptyState
        icon={CalendarClock}
        title="No viewing requests yet"
        description="Use the “Request viewing” button on any listing to book a property visit."
      />
    );
  }

  return (
    <>
      <ul className={`flex flex-col gap-3 ${refreshing ? "opacity-60" : ""}`} aria-label="My viewing requests">
        {appointments.map((appointment) => (
          <li key={appointment.id} className="rounded-lg border bg-card p-4">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <a href={`/property/${appointment.property.slug}`} className="text-sm font-medium hover:underline">
                    {appointment.property.title}
                  </a>
                  <Badge variant="outline" className={`text-[10px] ${VIEWING_STATUS_BADGE[appointment.status] ?? ""}`}>
                    {labelize(appointment.status)}
                  </Badge>
                </div>
                <p className="mt-1.5 inline-flex items-center gap-1.5 text-sm">
                  <CalendarClock className="h-4 w-4 text-bronze" />
                  Preferred slot: <span className="font-medium">{formatDateTime(appointment.preferredAt)}</span>
                </p>
                <p className="mt-1 text-xs text-muted-foreground">
                  Agent: {appointment.agent?.name ?? "—"}{appointment.agent?.agency ? ` · ${appointment.agent.agency}` : ""}
                </p>
                {appointment.note && <p className="mt-1.5 max-w-prose rounded-md bg-muted px-3 py-2 text-sm text-muted-foreground">Your note: {appointment.note}</p>}
                {agentNoteOf(appointment) && (
                  <p className="mt-1.5 max-w-prose text-xs text-muted-foreground">Agent note: {agentNoteOf(appointment)}</p>
                )}
                <p className="mt-2 text-xs text-muted-foreground">{statusHintOf(appointment)}</p>
              </div>
              {REQUESTER_CANCELLABLE_STATUSES.includes(appointment.status) && (
                <Button size="sm" variant="outline" className="shrink-0" onClick={() => setCancelTarget(appointment)}>
                  <CalendarX2 className="mr-1.5 h-4 w-4" /> Cancel
                </Button>
              )}
            </div>
          </li>
        ))}
      </ul>

      <ConfirmDialog
        open={cancelTarget != null}
        onOpenChange={(open) => !open && setCancelTarget(null)}
        title="Cancel this viewing request?"
        description={
          <>
            The agent will be notified that &ldquo;{cancelTarget?.property.title}&rdquo; viewing on{" "}
            {cancelTarget ? formatDateTime(cancelTarget.preferredAt) : ""} is cancelled.
          </>
        }
        confirmLabel="Cancel viewing"
        cancelLabel="Keep request"
        onConfirm={handleCancel}
      />
    </>
  );
}
