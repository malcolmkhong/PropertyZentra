"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { formatDateTime, labelize } from "@/lib/format";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { EmptyState } from "@/components/shared/empty-state";
import { CalendarClock, CalendarX2, MapPin } from "lucide-react";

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

const STATUS_BADGE: Record<string, string> = {
  REQUESTED: "border-bronze-light bg-bronze-100 text-bronze-dark",
  SCHEDULED: "border-emerald-200 bg-emerald-50 text-emerald-800",
  COMPLETED: "border-transparent bg-charcoal text-white",
  CANCELLED: "border-transparent bg-muted text-muted-foreground",
  DECLINED: "border-destructive/40 bg-destructive/10 text-destructive",
};

const STATUS_HINT: Record<string, string> = {
  REQUESTED: "Waiting for the agent to confirm your preferred slot.",
  SCHEDULED: "Confirmed — the agent will meet you at the property.",
  COMPLETED: "This viewing has taken place.",
  CANCELLED: "You cancelled this viewing request.",
  DECLINED: "The agent could not accommodate this request.",
};

export function MyViewings({ appointments }: { appointments: Appointment[] }) {
  const router = useRouter();
  const [cancelTarget, setCancelTarget] = useState<Appointment | null>(null);
  const [busy, startTransition] = useTransition();

  async function handleCancel() {
    if (!cancelTarget) return;
    const res = await fetch(`/api/account/appointments/${cancelTarget.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status: "CANCELLED" }),
    });
    const data = await res.json().catch(() => null);
    setCancelTarget(null);
    if (!res.ok) {
      toast.error(data?.error || "Could not cancel the viewing request.");
      return;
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
      <ul className={`flex flex-col gap-3 ${busy ? "opacity-60" : ""}`} aria-label="My viewing requests">
        {appointments.map((a) => (
          <li key={a.id} className="rounded-lg border bg-card p-4">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <a href={`/property/${a.property.slug}`} className="text-sm font-medium hover:underline">
                    {a.property.title}
                  </a>
                  <Badge variant="outline" className={`text-[10px] ${STATUS_BADGE[a.status] ?? ""}`}>
                    {labelize(a.status)}
                  </Badge>
                </div>
                <p className="mt-1.5 inline-flex items-center gap-1.5 text-sm">
                  <CalendarClock className="h-4 w-4 text-bronze" />
                  Preferred slot: <span className="font-medium">{formatDateTime(a.preferredAt)}</span>
                </p>
                <p className="mt-1 text-xs text-muted-foreground">
                  Agent: {a.agent?.name ?? "—"}{a.agent?.agency ? ` · ${a.agent.agency}` : ""}
                </p>
                {a.note && <p className="mt-1.5 max-w-prose rounded-md bg-muted px-3 py-2 text-sm text-muted-foreground">Your note: {a.note}</p>}
                {a.responseNote && a.status !== "CANCELLED" && (
                  <p className="mt-1.5 max-w-prose text-xs text-muted-foreground">Agent note: {a.responseNote}</p>
                )}
                <p className="mt-2 text-xs text-muted-foreground">{STATUS_HINT[a.status]}</p>
              </div>
              {["REQUESTED", "SCHEDULED"].includes(a.status) && (
                <Button size="sm" variant="outline" className="shrink-0" onClick={() => setCancelTarget(a)}>
                  <CalendarX2 className="mr-1.5 h-4 w-4" /> Cancel
                </Button>
              )}
            </div>
          </li>
        ))}
      </ul>

      <AlertDialog open={cancelTarget != null} onOpenChange={(open) => !open && setCancelTarget(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Cancel this viewing request?</AlertDialogTitle>
            <AlertDialogDescription>
              The agent will be notified that &ldquo;{cancelTarget?.property.title}&rdquo; viewing on{" "}
              {cancelTarget ? formatDateTime(cancelTarget.preferredAt) : ""} is cancelled.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep request</AlertDialogCancel>
            <AlertDialogAction onClick={handleCancel} className="bg-destructive text-white hover:bg-destructive/90">
              Cancel viewing
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
