/**
 * [INPUT]: no runtime dependencies; reads workflow timeout values and UTC clock values
 * [OUTPUT]: exports WORKFLOW_DEFAULT_TIMEOUT_MINUTES, WORKFLOW_RUN_STALE_GRACE_MS, workflowRunTimeoutMs(), workflowRunDeadline(), remainingWorkflowRunMs() and isWorkflowRunStale()
 * [POS]: pure timing policy for src/lib/automation; engine.ts uses it for execution deadlines and stale recovery, and tests import it without Prisma
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */

/** Fallback total run budget when a workflow row has no valid timeoutMinutes. */
export const WORKFLOW_DEFAULT_TIMEOUT_MINUTES = 10;
/** Extra time after the run deadline before another instance may close a RUNNING row. */
export const WORKFLOW_RUN_STALE_GRACE_MS = 5 * 60_000;

function normalizedTimeoutMinutes(value: number | null | undefined): number {
  return typeof value === "number" && Number.isFinite(value) && value > 0 ? value : WORKFLOW_DEFAULT_TIMEOUT_MINUTES;
}

/** Total run budget: the workflow timeout, optionally capped by the caller's execution window. */
export function workflowRunTimeoutMs(timeoutMinutes?: number | null, maxRuntimeMs?: number | null): number {
  const budget = normalizedTimeoutMinutes(timeoutMinutes) * 60_000;
  return typeof maxRuntimeMs === "number" && Number.isFinite(maxRuntimeMs) && maxRuntimeMs > 0
    ? Math.min(budget, maxRuntimeMs)
    : budget;
}

export function workflowRunDeadline(startedAt: Date, timeoutMinutes?: number | null, maxRuntimeMs?: number | null): number {
  return startedAt.getTime() + workflowRunTimeoutMs(timeoutMinutes, maxRuntimeMs);
}

export function remainingWorkflowRunMs(deadlineAt: number, now = Date.now()): number {
  return Math.max(0, deadlineAt - now);
}

/** A RUNNING row is stale only after its own timeout and the grace window have passed. */
export function isWorkflowRunStale(startedAt: Date, now: Date, timeoutMinutes?: number | null): boolean {
  return now.getTime() > workflowRunDeadline(startedAt, timeoutMinutes) + WORKFLOW_RUN_STALE_GRACE_MS;
}
