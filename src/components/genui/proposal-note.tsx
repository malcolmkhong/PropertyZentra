"use client";

/**
 * The line a block shows after one of its actions prepared a change (listing card "Book a viewing",
 * a record row's "Cancel request", a form's "Review change", a run's "Cancel run"). It reads the live
 * status of that confirmation card from the dock — never a stale "sent for review" once the card is
 * done, denied or failed — says where the card is (below / above this block, found in the page) and
 * offers "Show card", which scrolls to it. A cancelled or expired card lets the block offer its
 * action again (`proposalClosed`).
 */
import { useEffect, useRef, useState } from "react";
import { CheckCircle2, CircleSlash, Clock, PenLine } from "lucide-react";
import type { ActionState } from "@/lib/ai/assistants/types";
import { fillText, type ChatLanguage } from "@/lib/chat/chat-i18n";
import { genuiStrings, type GenUiStrings } from "@/lib/genui/i18n";
import { cn } from "@/lib/core/utils";
import { useDock } from "@/components/chat/dock-context";

/** Where the card is, seen from the note (DOM order: the dock's column reads top to bottom). */
export type ProposalPlace = keyof GenUiStrings["proposalWhere"];

/** The card's live state (PROPOSED until the dock knows more); null without a card. */
export function useProposalState(approvalId: string | undefined): ActionState | null {
  const { actions } = useDock();
  if (!approvalId) return null;
  return actions.statuses[approvalId]?.state ?? "PROPOSED";
}

/** A card that was cancelled or expired: nothing is pending, the block may offer its action again. */
export function proposalClosed(state: ActionState | null): boolean {
  return state === "CANCELLED" || state === "EXPIRED";
}

/** The confirmation cards of this approval in the page (ActionCard sets `data-approval-id`). */
function cardsOf(approvalId: string): HTMLElement[] {
  return [...document.querySelectorAll<HTMLElement>(`[data-approval-id="${CSS.escape(approvalId)}"]`)];
}

function cardPlace(note: Element | null, approvalId: string): ProposalPlace {
  const cards = note ? cardsOf(approvalId) : [];
  if (cards.length === 0) return "elsewhere";
  return cards.some((card) => note!.compareDocumentPosition(card) & Node.DOCUMENT_POSITION_FOLLOWING) ? "below" : "above";
}

/** The nearest card after the note, else the last one before it. */
function nearestCard(note: Element | null, approvalId: string): HTMLElement | undefined {
  const cards = cardsOf(approvalId);
  return cards.find((card) => note && note.compareDocumentPosition(card) & Node.DOCUMENT_POSITION_FOLLOWING) ?? cards[cards.length - 1];
}

const STATE_TEXT: Record<ActionState, "proposalReview" | "proposalAwaiting" | "proposalDone" | "proposalDenied" | "proposalFailed"> = {
  PROPOSED: "proposalReview",
  PENDING: "proposalAwaiting",
  APPROVED: "proposalDone",
  REJECTED: "proposalDenied",
  FAILED: "proposalFailed",
  CANCELLED: "proposalReview",
  EXPIRED: "proposalReview",
};

export function ProposalNote({ approvalId, lang, label, className }: {
  approvalId: string;
  lang: ChatLanguage;
  /** what was prepared ("Book a viewing"), shown first */
  label?: string;
  className?: string;
}) {
  const strings = genuiStrings(lang);
  const state = useProposalState(approvalId) ?? "PROPOSED";
  const ref = useRef<HTMLParagraphElement>(null);
  const [place, setPlace] = useState<ProposalPlace>("elsewhere");

  // the card may mount after the note (it arrives with the block event): look again after every render
  useEffect(() => {
    const frame = requestAnimationFrame(() => setPlace(cardPlace(ref.current, approvalId)));
    return () => cancelAnimationFrame(frame);
  });

  const Icon = state === "APPROVED" ? CheckCircle2 : state === "REJECTED" || state === "FAILED" ? CircleSlash : state === "PENDING" ? Clock : PenLine;
  const showCard = () => {
    const card = nearestCard(ref.current, approvalId);
    if (!card) return;
    card.scrollIntoView({ behavior: "smooth", block: "center" });
    card.focus({ preventScroll: true });
  };

  return (
    <p ref={ref} aria-live="polite" className={cn("flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[11px] text-muted-foreground", className)}>
      <Icon className={cn("size-3.5 shrink-0", state === "APPROVED" ? "text-emerald-700" : state === "REJECTED" || state === "FAILED" ? "text-destructive" : "text-bronze-dark")} aria-hidden />
      {label && <span className="font-medium text-foreground">{label} ·</span>}
      <span>{fillText(strings[STATE_TEXT[state]], { where: strings.proposalWhere[place] })}</span>
      {place !== "elsewhere" && (
        <button type="button" onClick={showCard} className="inline-flex h-6 items-center font-medium text-bronze-dark hover:underline max-sm:h-11">
          {strings.showCard}
        </button>
      )}
    </p>
  );
}
