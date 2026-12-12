"use client";

/**
 * slot-picker view: a compact real-slot grid from viewing_slots. Unavailable slots are disabled
 * with the service's reason; the selected slot is outlined. "Review slot" only PREPARES the write
 * through onAction (`propose`): booking uses viewing_request_create / hold, rescheduling uses
 * appointment_propose_time. Nothing is booked here.
 */
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/core/utils";
import type { BlockSkeletonProps, BlockViewProps } from "@/lib/genui/types";
import { ProposalNote, proposalClosed, useProposalState } from "../../proposal-note";
import { SLOT_PICKER_TEXT, slotTimeLabel, type SlotPickerProps, type SlotPickerState, type ViewingSlot } from "./spec";

function reasonFor(slot: ViewingSlot, lang: BlockViewProps["lang"]): string | undefined {
  if (slot.available) return undefined;
  const text = SLOT_PICKER_TEXT[lang];
  return slot.reason ? `${text.unavailable} — ${slot.reason}` : text.unavailable;
}

export function View({ props, state, lang, readOnly, onAction }: BlockViewProps<SlotPickerProps, SlotPickerState>) {
  const text = SLOT_PICKER_TEXT[lang];
  const prepared = useProposalState(state?.submitted);
  const [selectedAt, setSelectedAt] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (state?.submitted && !proposalClosed(prepared)) {
    return (
      <ProposalNote
        approvalId={state.submitted}
        lang={lang}
        label={props.mode === "reschedule" ? text.review : text.choose}
        className="rounded-lg border border-dashed px-3 py-2 text-xs"
      />
    );
  }

  const reschedule = props.mode === "reschedule";
  const selected = props.slots.find((item) => item.startsAt === selectedAt && item.available);
  const canReview = !readOnly && !busy && Boolean(selected) && (!reschedule || Boolean(props.appointmentId));

  const review = async () => {
    if (!selected || !canReview) return;
    setBusy(true);
    setError(null);
    try {
      const outcome = reschedule
        ? await onAction("chooseReschedule", {
            id: props.appointmentId,
            proposedAt: selected.startsAt,
            reason: text.rescheduleReason,
          })
        : await onAction("hold", { listing: props.propertyId, preferredAt: selected.startsAt });
      if (!outcome.ok) setError(outcome.error || text.failed);
    } finally {
      setBusy(false);
    }
  };

  return (
    <section aria-label={text.title} className="@container flex w-full min-w-0 flex-col gap-2">
      <div className="flex min-w-0 flex-wrap items-baseline justify-between gap-x-2 gap-y-0.5">
        <h4 className="min-w-0 truncate text-xs font-semibold text-foreground">
          {text.title}
          {props.propertyTitle ? ` · ${props.propertyTitle}` : ""}
        </h4>
        <span className="shrink-0 text-[10px] text-muted-foreground">
          {[props.date, text.timezone].filter(Boolean).join(" · ")}
        </span>
      </div>

      <div role="group" aria-label={text.title} className="grid grid-cols-2 gap-1.5 @[420px]:grid-cols-3 @[600px]:grid-cols-4">
        {props.slots.map((slot) => {
          const chosen = slot.startsAt === selectedAt;
          const disabled = readOnly || busy || !slot.available;
          return (
            <button
              key={slot.startsAt}
              type="button"
              disabled={disabled}
              aria-pressed={chosen}
              title={reasonFor(slot, lang)}
              aria-label={`${slot.label || slotTimeLabel(slot.startsAt)} — ${slot.available ? text.available : reasonFor(slot, lang) ?? text.unavailable}`}
              onClick={() => {
                setSelectedAt(slot.startsAt);
                setError(null);
              }}
              className={cn(
                "flex min-h-11 flex-col items-center justify-center rounded-md border px-2 py-1.5 text-xs transition-colors",
                slot.available ? "border-border bg-background hover:border-bronze-dark hover:bg-muted" : "cursor-not-allowed border-muted bg-muted/50 text-muted-foreground line-through",
                chosen && "border-bronze-dark bg-bronze-dark/10 font-semibold text-bronze-dark ring-1 ring-bronze-dark",
                busy && "opacity-70",
              )}
            >
              <span>{slot.label || slotTimeLabel(slot.startsAt)}</span>
              <span className="text-[10px] font-normal opacity-80">{slot.available ? (chosen ? text.selected : text.available) : text.unavailable}</span>
            </button>
          );
        })}
      </div>

      {error && <p role="alert" className="text-[11px] text-destructive">{error}</p>}

      <div className="flex flex-wrap items-center gap-2">
        <Button type="button" size="sm" disabled={!canReview} onClick={() => void review()} className="max-sm:h-11 max-sm:w-full">
          {text.review}
        </Button>
        <span className="min-w-0 truncate text-[11px] text-muted-foreground" aria-live="polite">
          {selected ? `${text.selected}: ${selected.label || slotTimeLabel(selected.startsAt)}` : text.noSelection}
        </span>
      </div>
    </section>
  );
}

export function Skeleton(_: BlockSkeletonProps<SlotPickerProps>) {
  return (
    <div aria-busy className="flex w-full flex-col gap-2 rounded-lg border p-3">
      <div className="h-4 w-40 animate-pulse rounded bg-muted" />
      <div className="grid grid-cols-2 gap-1.5 @[420px]:grid-cols-3 @[600px]:grid-cols-4">
        {[0, 1, 2, 3, 4, 5].map((index) => <div key={index} className="h-11 animate-pulse rounded-md bg-muted" />)}
      </div>
      <div className="h-8 w-28 animate-pulse rounded bg-muted" />
    </div>
  );
}
