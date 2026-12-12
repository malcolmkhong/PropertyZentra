/**
 * run-progress props over a run's life (pure; used by executors/automation.ts through the run
 * writer and by the tests): the start snapshot of a copilot / workflow run, its journal and step
 * changes while it works, and the final outcome. Every function returns a new snapshot; the run
 * writer stores whole snapshots, so a late or repeated write can never mix two states.
 */
import {
  JOURNAL_MESSAGE_MAX,
  MAX_JOURNAL_LINES,
  MAX_RUN_STEPS,
  type JournalLine,
  type RunPhase,
  type RunProgressProps,
  type RunStep,
  type StepStatus,
} from "./spec";

/** A run journal entry (automation/copilots RunLog). */
export type RunLogLine = { ts: string; level: "INFO" | "WARN" | "ERROR"; message: string };

const clip = (value: string, max: number) => (value.length <= max ? value : `${value.slice(0, max - 1)}…`);

/** The latest journal lines as the block shows them. */
export function journalOf(logs: readonly RunLogLine[]): JournalLine[] {
  return logs.slice(-MAX_JOURNAL_LINES).map((log) => ({ ts: log.ts.slice(0, 40), level: log.level, message: clip(log.message.replace(/\s+/g, " ").trim(), JOURNAL_MESSAGE_MAX) }));
}

export function copilotStart(input: { ref: string; name: string; startedAt: Date }): RunProgressProps {
  return { kind: "copilot", name: clip(input.name, 120), ref: input.ref, phase: "running", startedAt: input.startedAt.toISOString(), steps: [], journal: [] };
}

export function workflowStart(input: { runId: string; name: string; startedAt: Date; steps: readonly { key: string; label: string }[] }): RunProgressProps {
  return {
    kind: "workflow",
    name: clip(input.name, 120),
    ref: input.runId,
    runId: input.runId,
    phase: "running",
    startedAt: input.startedAt.toISOString(),
    steps: input.steps.slice(0, MAX_RUN_STEPS).map((step): RunStep => ({ key: clip(step.key, 80), label: clip(step.label || step.key, 120), status: "pending" })),
    journal: [],
  };
}

/** A new journal (progress of a copilot, or the workflow's journal). Ignored once the run finished. */
export function withJournal(props: RunProgressProps, logs: readonly RunLogLine[]): RunProgressProps {
  if (props.phase !== "running") return props;
  return { ...props, journal: journalOf(logs) };
}

/** The workflow engine's step states (in step order), produced items and journal. */
export function withWorkflowProgress(props: RunProgressProps, progress: { steps: readonly { state: StepStatus }[]; items: number; logs: readonly RunLogLine[] }): RunProgressProps {
  if (props.phase !== "running") return props;
  const steps = props.steps.map((step, index) => ({ ...step, status: progress.steps[index]?.state ?? step.status }));
  return { ...props, steps, items: progress.items, journal: journalOf(progress.logs) };
}

export function withCancelRequested(props: RunProgressProps): RunProgressProps {
  return props.phase === "running" ? { ...props, cancelRequested: true } : props;
}

/** WorkflowRun.status → phase. */
export function phaseOfWorkflowStatus(status: string): Exclude<RunPhase, "running"> {
  switch (status) {
    case "SUCCESS": return "success";
    case "PARTIAL": return "partial";
    case "CANCELLED": return "cancelled";
    default: return "failed";
  }
}

export type RunOutcome = {
  phase: Exclude<RunPhase, "running">;
  finishedAt: Date;
  items?: number;
  summary?: string;
  error?: string;
  approvals?: string;
  warnings?: number;
  logs?: readonly RunLogLine[];
};

/**
 * The final snapshot. Steps still marked running / pending end as failed / skipped (a failed or
 * cancelled run does not reach them); a successful run's steps are done.
 */
export function finishedRun(props: RunProgressProps, outcome: RunOutcome): RunProgressProps {
  const settle = (status: StepStatus): StepStatus => {
    if (status === "running") return outcome.phase === "success" ? "done" : outcome.phase === "cancelled" ? "skipped" : "failed";
    if (status === "pending") return outcome.phase === "success" ? "done" : "skipped";
    return status;
  };
  const { cancelRequested: _cancel, ...rest } = props;
  void _cancel;
  return {
    ...rest,
    phase: outcome.phase,
    finishedAt: outcome.finishedAt.toISOString(),
    steps: props.steps.map((step) => ({ ...step, status: settle(step.status) })),
    ...(outcome.logs ? { journal: journalOf(outcome.logs) } : {}),
    ...(outcome.items !== undefined ? { items: outcome.items } : {}),
    ...(outcome.summary ? { summary: clip(outcome.summary, 400) } : {}),
    ...(outcome.error ? { error: clip(outcome.error, 300) } : {}),
    ...(outcome.approvals ? { approvals: clip(outcome.approvals, 240) } : {}),
    ...(outcome.warnings !== undefined ? { warnings: outcome.warnings } : {}),
  };
}
