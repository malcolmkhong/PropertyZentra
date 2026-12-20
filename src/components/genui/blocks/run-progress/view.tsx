"use client";

/**
 * run-progress view: a copilot or workflow run started from the chat, in the AI Elements
 * "Task / Subagent" look — header (kind · name, phase badge, elapsed time), the workflow's steps as
 * a vertical list (a copilot: its latest journal lines), then the outcome (summary / items, error,
 * what landed in the Approval Center) and links. The run's writer updates the block on the server;
 * the dock's session watcher brings each new rev, so it moves Running → Done without a reload.
 * Workflows can be cancelled while they run ("Cancel run" → the usual confirmation card).
 */
import { useEffect, useState } from "react";
import Link from "next/link";
import { Ban, Bot, CheckCircle2, Circle, ExternalLink, Loader2, MinusCircle, Workflow, XCircle } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { fillText } from "@/lib/chat/chat-i18n";
import { APP_TIME_ZONE } from "@/lib/core/format";
import type { BlockSkeletonProps, BlockViewProps } from "@/lib/genui/types";
import { cn } from "@/lib/core/utils";
import { ProposalNote, proposalClosed, useProposalState } from "../../proposal-note";
import { RUN_PROGRESS_TEXT, currentStep, runPageHref, type JournalLine, type RunPhase, type RunProgressProps, type StepStatus } from "./spec";

/** A run that reported nothing for this long is probably gone (server restart). */
const STALE_MS = 3 * 60 * 60_000;

const PHASE_BADGE: Record<RunPhase, string> = {
  running: "border-bronze-100 bg-bronze-50 text-bronze-dark",
  success: "border-emerald-200 bg-emerald-50 text-emerald-800",
  partial: "border-amber-200 bg-amber-50 text-amber-800",
  failed: "border-destructive/40 bg-destructive/10 text-destructive",
  cancelled: "border-transparent bg-muted text-muted-foreground",
};

function StepIcon({ status }: { status: StepStatus }) {
  const common = "mt-0.5 size-3.5 shrink-0";
  switch (status) {
    case "running": return <Loader2 className={cn(common, "animate-spin text-bronze-dark")} aria-hidden />;
    case "done": return <CheckCircle2 className={cn(common, "text-emerald-600")} aria-hidden />;
    case "failed": return <XCircle className={cn(common, "text-destructive")} aria-hidden />;
    case "skipped": return <MinusCircle className={cn(common, "text-muted-foreground")} aria-hidden />;
    default: return <Circle className={cn(common, "text-muted-foreground/60")} aria-hidden />;
  }
}

function journalStatus(line: JournalLine, last: boolean, running: boolean): StepStatus {
  if (line.level === "ERROR") return "failed";
  if (last && running) return "running";
  return "done";
}

/** "45s", "3m 05s", "1h 12m". */
export function formatElapsed(ms: number): string {
  const seconds = Math.max(0, Math.round(ms / 1000));
  if (seconds < 60) return `${seconds}s`;
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes}m ${String(seconds % 60).padStart(2, "0")}s`;
  return `${Math.floor(minutes / 60)}h ${String(minutes % 60).padStart(2, "0")}m`;
}

function clockTime(iso: string): string {
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? "" : date.toLocaleTimeString("en-MY", { hour: "numeric", minute: "2-digit", timeZone: APP_TIME_ZONE });
}

/** Now, ticking every second while the run is live. */
function useNow(live: boolean): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!live) return;
    const timer = setInterval(() => setNow(Date.now()), 1_000);
    return () => clearInterval(timer);
  }, [live]);
  return now;
}

const linkClass = "inline-flex h-7 items-center gap-1 rounded-md px-1.5 font-medium text-bronze-dark hover:bg-muted max-sm:h-11";

export function View({ props, lang, expanded, readOnly, onAction }: BlockViewProps<RunProgressProps>) {
  const text = RUN_PROGRESS_TEXT[lang];
  const running = props.phase === "running";
  const now = useNow(running);
  /** `approvalId`: the cancellation card this block prepared (its live status shows here) */
  const [cancel, setCancel] = useState<{ busy: boolean; approvalId: string | null; error: string | null }>({ busy: false, approvalId: null, error: null });
  const cancelState = useProposalState(cancel.approvalId ?? undefined);
  const cancelPrepared = !!cancel.approvalId && !proposalClosed(cancelState);

  const started = Date.parse(props.startedAt);
  const ended = props.finishedAt ? Date.parse(props.finishedAt) : now;
  const elapsed = Number.isFinite(started) && Number.isFinite(ended) ? formatElapsed(ended - started) : "";
  const stale = running && Number.isFinite(started) && now - started > STALE_MS;
  const current = currentStep(props);
  const doneSteps = props.steps.filter((step) => step.status === "done").length;
  const KindIcon = props.kind === "workflow" ? Workflow : Bot;
  const showJournal = props.kind === "copilot" || expanded;
  const canCancel = running && props.kind === "workflow" && !!props.runId && !readOnly && !props.cancelRequested && !cancelPrepared;

  const requestCancel = async () => {
    setCancel({ busy: true, approvalId: null, error: null });
    const outcome = await onAction("cancel", { id: props.runId });
    setCancel(outcome.ok ? { busy: false, approvalId: outcome.action?.approvalId ?? null, error: null } : { busy: false, approvalId: null, error: outcome.error });
  };

  return (
    <section aria-label={`${text[props.kind]} ${props.name}`} aria-busy={running} className="@container flex w-full min-w-0 flex-col gap-2 rounded-lg border p-3">
      <header className="flex min-w-0 items-start gap-2 pr-8 max-sm:pr-12">
        <KindIcon className="mt-0.5 size-4 shrink-0 text-bronze-dark" aria-hidden />
        <div className="flex min-w-0 flex-1 flex-col">
          <p className="truncate text-xs font-medium">
            <span className="text-muted-foreground">{text[props.kind]} · </span>
            {props.name}
          </p>
          <p className="text-[11px] text-muted-foreground">
            {fillText(text.started, { time: clockTime(props.startedAt) })}
            {elapsed && ` · ${elapsed}`}
            {props.steps.length > 0 && ` · ${current && running ? fillText(text.stepOf, { n: current.n, total: props.steps.length }) : `${doneSteps}/${props.steps.length}`}`}
          </p>
        </div>
        <Badge variant="outline" className={cn("shrink-0 gap-1 text-[10px]", PHASE_BADGE[props.phase])}>
          {running && <Loader2 className="size-3 animate-spin" aria-hidden />}
          {text.phase[props.phase]}
        </Badge>
      </header>

      {props.steps.length > 0 && (
        <ol className="flex flex-col gap-1" aria-label={text[props.kind]}>
          {props.steps.map((step, index) => (
            <li key={`${step.key}-${index}`} className="flex min-w-0 items-start gap-2 text-xs">
              <StepIcon status={step.status} />
              <span className={cn("min-w-0 flex-1 break-words", step.status === "pending" || step.status === "skipped" ? "text-muted-foreground" : "")}>{step.label}</span>
              <span className="shrink-0 text-[10px] text-muted-foreground">{text.step[step.status]}</span>
            </li>
          ))}
        </ol>
      )}

      {showJournal && props.journal.length > 0 && (
        <ol className="flex flex-col gap-1 border-l pl-2.5" aria-label={text.journal}>
          {props.journal.map((line, index) => (
            <li key={`${line.ts}-${index}`} className="flex min-w-0 items-start gap-2 text-[11px] text-muted-foreground">
              <StepIcon status={journalStatus(line, index === props.journal.length - 1, running)} />
              <span className={cn("min-w-0 break-words", line.level === "WARN" && "text-amber-800", line.level === "ERROR" && "text-destructive")}>{line.message}</span>
            </li>
          ))}
        </ol>
      )}

      {!running && (
        <div className="flex flex-col gap-1 text-xs">
          {(props.summary || props.items !== undefined) && <p>{props.summary ?? fillText(text.items, { n: props.items ?? 0 })}</p>}
          {props.error && <p className="break-words text-destructive">{props.error}</p>}
          {(props.approvals || (props.warnings ?? 0) > 0) && (
            <p className="text-[11px] text-muted-foreground">
              {props.approvals && fillText(text.approvals, { text: props.approvals })}
              {props.approvals && (props.warnings ?? 0) > 0 && " · "}
              {(props.warnings ?? 0) > 0 && fillText(text.warnings, { n: props.warnings ?? 0 })}
            </p>
          )}
        </div>
      )}

      {running && props.cancelRequested && <p className="text-[11px] text-muted-foreground">{text.cancelling}</p>}
      {running && cancelPrepared && !props.cancelRequested && <ProposalNote approvalId={cancel.approvalId!} lang={lang} />}
      {cancel.error && <p className="text-[11px] text-destructive">{fillText(text.cancelFailed, { error: cancel.error })}</p>}
      {stale && <p className="text-[11px] text-amber-800">{text.stale}</p>}

      <div className="flex flex-wrap items-center gap-x-1 gap-y-0.5 text-[11px]">
        <Link href={runPageHref(props.kind)} className={linkClass}>
          <ExternalLink className="size-3" aria-hidden />
          {props.kind === "workflow" ? text.openWorkflows : text.openCopilots}
        </Link>
        {!running && (
          <>
            <Link href="/admin/approvals" className={linkClass}>{text.openApprovals}</Link>
            <Link href="/admin/logs" className={linkClass}>{text.openLogs}</Link>
          </>
        )}
        {canCancel && (
          <button type="button" disabled={cancel.busy} onClick={() => void requestCancel()} className={cn(linkClass, "ml-auto text-destructive disabled:opacity-60")}>
            {cancel.busy ? <Loader2 className="size-3 animate-spin" aria-hidden /> : <Ban className="size-3" aria-hidden />}
            {text.cancel}
          </button>
        )}
      </div>
    </section>
  );
}

export function Skeleton({ props, lang }: BlockSkeletonProps<RunProgressProps>) {
  const text = RUN_PROGRESS_TEXT[lang];
  const KindIcon = props.kind === "workflow" ? Workflow : Bot;
  return (
    <div aria-busy className="flex w-full flex-col gap-2 rounded-lg border p-3">
      <div className="flex items-center gap-2">
        <KindIcon className="size-4 shrink-0 text-bronze-dark" aria-hidden />
        <p className="min-w-0 flex-1 truncate text-xs font-medium">
          {props.kind && <span className="text-muted-foreground">{text[props.kind]} · </span>}
          {props.name ?? ""}
        </p>
        <Loader2 className="size-3.5 animate-spin text-bronze-dark" aria-hidden />
      </div>
      {[0, 1, 2].map((index) => (
        <div key={index} className="flex items-center gap-2">
          <div className="size-3.5 animate-pulse rounded-full bg-muted" />
          <div className="h-2.5 w-2/5 animate-pulse rounded bg-muted" />
        </div>
      ))}
    </div>
  );
}
