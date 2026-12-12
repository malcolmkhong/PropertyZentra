"use client";

/**
 * Confirmation cards (DESIGN D3): one per change the AI prepared, placed in the reply after the
 * steps and before the answer. Several changes in one reply sit under "N changes to review ·
 * Submit all". The card is the only place that says whether something happened.
 */
import Link from "next/link";
import { ArrowUpRight, PenLine } from "lucide-react";
import type { ActionProposal } from "@/lib/ai/assistants/types";
import { fillText } from "@/lib/chat/chat-i18n";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { CircularLoader } from "@/components/ui/loader";
import { cn } from "@/lib/core/utils";
import { ActionChanges } from "./action-changes";
import { ActionStatusBody } from "./action-status";
import { BRONZE_BUTTON } from "../dock-styles";
import { CARD_ACCENT, CARD_BADGE, cardBadgeLabel, cardView } from "./action-types";
import { useDock } from "../dock-context";
import { initialStatus } from "./use-action-status";
import { actionCardTitle } from "./action-title";

/** The cards of one reply. `focusFirst`: the reply answers the user's own message just now — focus its first button. */
export function ActionCards({ proposals, focusFirst = false }: { proposals: ActionProposal[]; focusFirst?: boolean }) {
  const { t, actions: { statuses, busy, decideMany }, viewerIsAdmin } = useDock();
  if (proposals.length === 0) return null;

  const inReview = proposals.filter((proposal) => statuses[proposal.approvalId]?.state === "PROPOSED");
  // "Submit all" when every card under review goes the same way; mixed sets are decided card by card
  const allSubmit = inReview.length > 1 && inReview.every((proposal) => proposal.needsApproval);
  const allConfirm = inReview.length > 1 && inReview.every((proposal) => !proposal.needsApproval);

  return (
    <div className="flex w-full flex-col gap-2">
      {proposals.length > 1 && (
        <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
          <span>{fillText(t.changesToReview, { count: proposals.length })}</span>
          {!viewerIsAdmin && (allSubmit || allConfirm) && (
            <Button
              size="xs"
              className={BRONZE_BUTTON}
              disabled={inReview.some((proposal) => busy.has(proposal.approvalId))}
              onClick={() => void decideMany(inReview.map((proposal) => proposal.approvalId), allSubmit ? "submit" : "confirm", t.errorGeneric)}
            >
              {allSubmit ? t.submitAll : t.confirmAll}
            </Button>
          )}
        </div>
      )}
      {proposals.map((proposal, index) => (
        <ActionCard key={proposal.approvalId} proposal={proposal} autoFocus={focusFirst && index === 0} />
      ))}
    </div>
  );
}

function ActionCard({ proposal, autoFocus }: { proposal: ActionProposal; autoFocus: boolean }) {
  const { t, language, actions: { statuses, busy }, viewerIsAdmin } = useDock();
  const status = statuses[proposal.approvalId] ?? initialStatus(proposal);
  const view = cardView(status.state, viewerIsAdmin);
  const working = busy.has(proposal.approvalId);
  const closed = view === "cancelled" || view === "expired";
  const showChanges = view === "review" || view === "needsOk" || view === "awaiting";
  const target = proposal.preview.target;
  // the one thing this change does ("Create price alert"), not the tool's permission label
  const title = actionCardTitle(proposal, language);

  return (
    <section
      aria-label={title}
      // a block's "Show card" (src/components/genui/proposal-note.tsx) finds and focuses the card by its approval
      data-approval-id={proposal.approvalId}
      tabIndex={-1}
      className={cn("@container flex w-full flex-col gap-2 rounded-lg border border-l-[3px] bg-card p-3 text-sm shadow-xs outline-none focus:ring-2 focus:ring-bronze/40", CARD_ACCENT[view], closed && "py-2 opacity-80")}
    >
      <header className="flex items-start gap-2">
        <PenLine className="mt-0.5 size-3.5 shrink-0 text-bronze-dark" aria-hidden />
        <h4 className="min-w-0 flex-1 text-sm font-medium leading-snug">{title}</h4>
        <span aria-live="polite" className="shrink-0">
          {working ? (
            <CircularLoader size="sm" className="size-4" />
          ) : (
            <Badge variant="outline" className={cn("font-medium", CARD_BADGE[view])}>{cardBadgeLabel(view, t)}</Badge>
          )}
        </span>
      </header>

      {!closed && target && (
        <p className="-mt-1 truncate pl-5.5 text-xs text-muted-foreground">
          {target.href ? (
            <Link href={target.href} className="inline-flex max-w-full items-center gap-0.5 hover:text-foreground hover:underline">
              <span className="truncate">{target.label}</span>
              <ArrowUpRight className="size-3 shrink-0" aria-hidden />
            </Link>
          ) : (
            target.label
          )}
        </p>
      )}

      {showChanges && <ActionChanges changes={proposal.preview.changes} />}
      {!closed && <ActionStatusBody proposal={proposal} status={status} view={view} autoFocus={autoFocus} />}
    </section>
  );
}
