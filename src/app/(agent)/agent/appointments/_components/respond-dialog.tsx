"use client";

/** Agent viewings: confirm a status change (Confirm / Decline / Complete / Cancel) with an optional note to the requester. */
import { useState } from "react";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { formatDateTime } from "@/lib/core/format";

/** Same limit as RESPONSE_NOTE_MAX in services/appointments (that module is server-only). */
const NOTE_MAX = 1000;

export type RespondStatus = "SCHEDULED" | "DECLINED" | "COMPLETED" | "CANCELLED";

export type RespondTarget = {
  appointment: { id: string; name: string; preferredAt: Date | string; responseNote: string | null; hasAccount: boolean };
  status: RespondStatus;
};

const COPY: Record<RespondStatus, { title: string; action: string; confirmLabel: string; pendingLabel: string; noteLabel: string; placeholder: string; destructive: boolean }> = {
  SCHEDULED: {
    title: "Confirm this viewing?",
    action: "is confirmed",
    confirmLabel: "Confirm viewing",
    pendingLabel: "Confirming…",
    noteLabel: "Note to the requester (optional)",
    placeholder: "e.g. Please bring your IC. Meet me at the guardhouse.",
    destructive: false,
  },
  DECLINED: {
    title: "Decline this request?",
    action: "is declined",
    confirmLabel: "Decline request",
    pendingLabel: "Declining…",
    noteLabel: "Reason (optional, recommended)",
    placeholder: "e.g. The unit is no longer available on that day. Please request another slot.",
    destructive: true,
  },
  COMPLETED: {
    title: "Mark this viewing as completed?",
    action: "is marked completed",
    confirmLabel: "Mark completed",
    pendingLabel: "Saving…",
    noteLabel: "Note to the requester (optional)",
    placeholder: "e.g. Thanks for coming. The owner is open to offers until Friday.",
    destructive: false,
  },
  CANCELLED: {
    title: "Cancel this viewing?",
    action: "is cancelled",
    confirmLabel: "Cancel viewing",
    pendingLabel: "Cancelling…",
    noteLabel: "Reason (optional, recommended)",
    placeholder: "e.g. The owner has withdrawn the listing. Sorry for the trouble.",
    destructive: true,
  },
};

/** Dialog description: who is told what (guests have no account, so nobody is notified). */
function describe(target: RespondTarget | null, action: string): string {
  if (!target) return "";
  const { name, preferredAt, hasAccount } = target.appointment;
  const when = formatDateTime(preferredAt);
  return hasAccount ? `${name} will be notified that the viewing on ${when} ${action}.` : `The viewing with ${name} on ${when} ${action}.`;
}

export function RespondDialog({
  target,
  pending,
  onClose,
  onConfirm,
}: {
  target: RespondTarget | null;
  pending: boolean;
  onClose: () => void;
  onConfirm: (note: string) => void;
}) {
  const [note, setNote] = useState("");
  // keep showing the last target while the dialog animates closed; start with an empty note for each new target
  const [shown, setShown] = useState(target);
  if (target && target !== shown) {
    setShown(target);
    setNote("");
  }
  const copy = COPY[shown?.status ?? "SCHEDULED"];
  const tooLong = note.trim().length > NOTE_MAX;

  return (
    <ConfirmDialog
      open={target !== null}
      onOpenChange={(open) => !open && onClose()}
      title={copy.title}
      description={describe(shown, copy.action)}
      confirmLabel={copy.confirmLabel}
      pendingLabel={copy.pendingLabel}
      cancelLabel="Back"
      destructive={copy.destructive}
      pending={pending}
      confirmDisabled={tooLong}
      onConfirm={() => onConfirm(note.trim())}
    >
      <div className="space-y-1.5">
        <Label htmlFor="viewing-response-note">{copy.noteLabel}</Label>
        <Textarea
          id="viewing-response-note"
          rows={3}
          maxLength={NOTE_MAX}
          value={note}
          onChange={(event) => setNote(event.target.value)}
          placeholder={copy.placeholder}
          disabled={pending}
        />
        <div className="flex justify-between gap-3 text-xs text-muted-foreground">
          <span>
            {shown && !shown.appointment.hasAccount
              ? "This requester has no account, so only you see this note. Contact them by email or phone."
              : shown?.appointment.responseNote
                ? "Leave empty to keep your earlier note."
                : "Shown to the requester in their viewings and notification."}
          </span>
          <span className="shrink-0 tabular-nums">
            {note.trim().length}/{NOTE_MAX}
          </span>
        </div>
      </div>
    </ConfirmDialog>
  );
}
