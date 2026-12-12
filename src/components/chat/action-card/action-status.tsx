"use client";

/**
 * Body and buttons of a confirmation card for its current state (DESIGN D3 table): review →
 * Cancel / Confirm or Submit for approval; awaiting → Withdraw; needs your OK (admins) → Deny /
 * Approve; done (with a one-time secret) / denied / couldn't apply → the result, nothing to press.
 */
import { useState } from "react";
import { Check, Copy, Info, KeyRound } from "lucide-react";
import type { ActionProposal, ActionStatus } from "@/lib/ai/assistants/types";
import { fillText, type ChatStrings } from "@/lib/chat/chat-i18n";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { cn } from "@/lib/core/utils";
import { formatClock } from "../dock-format";
import { ResultText, readableResult } from "../result-text";
import { actionCardTitle } from "./action-title";
import { BRONZE_BUTTON } from "../dock-styles";
import type { CardView } from "./action-types";
import { useDock } from "../dock-context";

/** Card buttons: 36 px on desktop, 44 px tap targets on a phone; stacked full width when the card is narrower than 280 px (dock < 340 px). */
const CARD_BUTTON = "h-11 sm:h-9";
const CARD_ROW = "flex flex-col-reverse gap-2 @[280px]:flex-row @[280px]:items-center @[280px]:justify-end";

export function ActionStatusBody({ proposal, status, view, autoFocus }: { proposal: ActionProposal; status: ActionStatus; view: CardView; autoFocus: boolean }) {
  const { t, language, actions: { busy, decide }, prefill, viewerName } = useDock();
  const working = busy.has(proposal.approvalId);
  const failText = t.errorGeneric;
  const decidedWho = status.decidedBy
    ? status.decidedBy === viewerName
      ? fillText(t.decidedByYou, { time: formatClock(status.decidedAt) })
      : fillText(t.decidedBy, { name: status.decidedBy, time: formatClock(status.decidedAt) })
    : null;

  switch (view) {
    case "review":
      return (
        <>
          <Notes notes={proposal.needsApproval ? [...proposal.preview.notes, t.needsApprovalNote] : proposal.preview.notes} />
          <div className={CARD_ROW}>
            <Button variant="ghost" size="sm" className={CARD_BUTTON} disabled={working} onClick={() => void decide(proposal.approvalId, "cancel", failText)}>
              {t.cancel}
            </Button>
            <Button
              size="sm"
              className={cn(CARD_BUTTON, BRONZE_BUTTON)}
              disabled={working}
              autoFocus={autoFocus}
              onClick={() => void decide(proposal.approvalId, proposal.needsApproval ? "submit" : "confirm", failText)}
            >
              {proposal.needsApproval ? t.submitForApproval : t.confirm}
            </Button>
          </div>
        </>
      );
    case "awaiting":
      return (
        <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-xs text-muted-foreground">
          <span>{fillText(t.submittedAt, { time: formatClock(status.submittedAt ?? proposal.createdAt) })}</span>
          <Button variant="link" size="xs" className="h-auto px-0 text-xs" disabled={working} onClick={() => void decide(proposal.approvalId, "withdraw", failText)}>
            {t.withdraw}
          </Button>
        </div>
      );
    case "needsOk":
      return <AdminDecision proposal={proposal} working={working} autoFocus={autoFocus} />;
    case "done":
      return (
        <>
          {status.outcome && <p className="text-xs text-foreground"><ResultText text={status.outcome} /></p>}
          {status.secret && <SecretField secret={status.secret} t={t} />}
          {decidedWho && <p className="text-[11px] text-muted-foreground">{fillText(proposal.needsApproval ? t.approvedLine : t.confirmedLine, { who: decidedWho })}</p>}
        </>
      );
    case "denied":
    case "failed": {
      const reason = view === "denied" ? status.note : status.outcome && readableResult(status.outcome);
      return (
        <>
          {reason && <p className="whitespace-pre-wrap break-words text-xs text-destructive">{reason}</p>}
          <p className="text-xs text-muted-foreground">{t.nothingChanged}</p>
          {view === "denied" && decidedWho && <p className="text-[11px] text-muted-foreground">{fillText(t.deniedLine, { who: decidedWho })}</p>}
          <Button
            variant="link"
            size="xs"
            className="h-auto self-start px-0 text-xs text-bronze-dark"
            onClick={() => prefill(view === "denied"
              ? fillText(t.revisePrompt, { title: actionCardTitle(proposal, language) })
              : fillText(t.fixPrompt, { title: actionCardTitle(proposal, language), reason: reason ?? "" }))}
          >
            {view === "denied" ? t.askRevise : t.askFix}
          </Button>
        </>
      );
    }
    default:
      return null;
  }
}

/** Admin's inline decision: Approve (asks once more for sensitive actions) or Deny with an optional note. */
function AdminDecision({ proposal, working, autoFocus }: { proposal: ActionProposal; working: boolean; autoFocus: boolean }) {
  const { t, language, actions: { decide } } = useDock();
  const [denying, setDenying] = useState(false);
  const [note, setNote] = useState("");
  const [confirming, setConfirming] = useState(false);
  const approve = () => void decide(proposal.approvalId, "approve", t.errorGeneric);

  if (denying) {
    return (
      <div className="flex flex-col gap-2">
        <Input value={note} onChange={(event) => setNote(event.target.value)} placeholder={t.denyNote} aria-label={t.denyNote} className="h-9 text-xs" autoFocus maxLength={500} />
        <div className={CARD_ROW}>
          <Button variant="ghost" size="sm" className={CARD_BUTTON} onClick={() => setDenying(false)}>{t.cancel}</Button>
          <Button variant="destructive" size="sm" className={CARD_BUTTON} disabled={working} onClick={() => void decide(proposal.approvalId, "deny", t.errorGeneric, note.trim() || undefined)}>
            {t.deny}
          </Button>
        </div>
      </div>
    );
  }
  return (
    <>
      <Notes notes={proposal.preview.notes} />
      <div className={CARD_ROW}>
        <Button variant="outline" size="sm" className={CARD_BUTTON} disabled={working} onClick={() => setDenying(true)}>{t.deny}</Button>
        <Button size="sm" className={cn(CARD_BUTTON, BRONZE_BUTTON)} disabled={working} autoFocus={autoFocus} onClick={() => (proposal.sensitive ? setConfirming(true) : approve())}>
          {t.approve}
        </Button>
      </div>
      <AlertDialog open={confirming} onOpenChange={setConfirming}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t.sensitiveTitle}</AlertDialogTitle>
            <AlertDialogDescription>{fillText(t.sensitiveBody, { title: actionCardTitle(proposal, language) })}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t.cancel}</AlertDialogCancel>
            <AlertDialogAction className={BRONZE_BUTTON} onClick={approve}>{t.approve}</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}

function Notes({ notes }: { notes: string[] }) {
  if (notes.length === 0) return null;
  return (
    <ul className="flex flex-col gap-0.5 text-xs text-muted-foreground">
      {notes.map((note) => (
        <li key={note} className="flex gap-1.5">
          <Info className="mt-0.5 size-3 shrink-0" aria-hidden />
          <span>{note}</span>
        </li>
      ))}
    </ul>
  );
}

/** A secret the action created (new API key…): shown once, with a Copy button. */
function SecretField({ secret, t }: { secret: string; t: ChatStrings }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="flex flex-col gap-1">
      <div className="flex items-center gap-1.5 rounded-md border bg-muted/60 py-1 pl-2 pr-1">
        <KeyRound className="size-3.5 shrink-0 text-bronze-dark" aria-hidden />
        <code className="min-w-0 flex-1 select-all break-all font-mono text-xs">{secret}</code>
        <Button
          variant="outline"
          size="xs"
          className="shrink-0"
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(secret);
              setCopied(true);
              setTimeout(() => setCopied(false), 1500);
            } catch { /* clipboard unavailable: the text stays selectable */ }
          }}
        >
          {copied ? <Check className="text-emerald-700" /> : <Copy />} {copied ? t.copied : t.copy}
        </Button>
      </div>
      <p className="text-[11px] font-medium text-bronze-dark">{t.secretWarning}</p>
    </div>
  );
}
