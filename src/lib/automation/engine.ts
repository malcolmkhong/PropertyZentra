/**
 * [INPUT]: depends on Prisma db, core formatters/error helper, notifications, automation copilots, and pure workflow timing policy
 * [OUTPUT]: exports workflow run lifecycle helpers: startWorkflowRun, runWorkflow, requestWorkflowCancel, hasActiveWorkflowRun, recoverInterruptedRuns, claimScheduledRun and isWorkflowRunning
 * [POS]: workflow execution core under src/lib/automation; the scheduler and admin/AI routes call it, and it owns the RUNNING state, cross-instance start lock, total run deadline and journal
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */

/**
 * Workflow engine — runs a workflow's steps (each step is one copilot, see
 * ./copilots) and journals the run in WorkflowRun.
 *
 * Reliability rules (the usual background-job pattern, built on our own tables):
 *  - Claim first: a scheduled run moves the workflow's nextRunAt forward before
 *    it starts, so the scheduler never picks the same occurrence twice.
 *  - One run at a time per workflow across instances; a DB advisory lock guards
 *    the active check + create, and the process set guards same-process calls.
 *  - Recovery: RUNNING rows are closed only after the workflow timeout plus a
 *    grace window, so a multi-instance scheduler never touches a live run.
 *  - Each run has a total deadline; each step has a time limit and is retried once.
 *  - Cancel: requested between steps; the run ends CANCELLED.
 */
import type { Prisma } from "@prisma/client";
import { db } from "@/lib/core/db";
import { parseList } from "@/lib/core/format";
import { notifyAdmins } from "@/lib/notifications/notify";
import { isLlmAgent, runAgent, type RunLog } from "@/lib/automation/copilots";
import { ServiceError, fail, ok, readComponentStatuses, runPipeline } from "@/lib/core/validation";
import { checkAiReadiness } from "@/lib/ai/runtime-config";
import { shouldStartInProcessScheduler } from "@/lib/automation/scheduler-gate";
import { errorMessage } from "@/lib/core/api-client";
import {
  isWorkflowRunStale,
  remainingWorkflowRunMs,
  workflowRunDeadline,
} from "@/lib/automation/workflow-policy";

export type { RunLog } from "@/lib/automation/copilots";

/** A step that takes longer than this is reported as failed (its work may still finish in the background). */
const STEP_TIMEOUT_MS = 10 * 60_000;
/** Pause before the single retry of a failed step. */
const STEP_RETRY_DELAY_MS = 30_000;
/** Copilot rows left RUNNING longer than this are reset to IDLE. */
const AI_AGENT_STALE_AFTER_MS = 60 * 60_000;
/** Failures that will not go away by trying again. */
const NON_RETRYABLE = /paused|cost limit|not set up|not fully set up|Unknown agent|no executable implementation|licensed data agreement/i;

type WorkflowRunStore = Pick<Prisma.TransactionClient, "workflowRun">;

export type WorkflowRunOptions = {
  /** Optional execution window cap (for example the cron route function lifetime). */
  maxRuntimeMs?: number;
};

export type WorkflowRunResult = { id: string; status: string; itemsCreated: number; summary: string; error?: string };

export type WorkflowStepState = "pending" | "running" | "done" | "failed" | "skipped";
/** A run's live progress: step states in step order, items so far, the journal (copies). */
export type WorkflowProgress = { runId: string; steps: { agentKey: string; state: WorkflowStepState }[]; items: number; logs: RunLog[] };
/**
 * Optional observer of a run (the chat's run-progress block). Called at every step change and
 * journal line; never awaited, and its errors / rejections are swallowed — an observer can never
 * break or slow the run.
 */
export type WorkflowRunHooks = { onProgress?: (progress: WorkflowProgress) => void | Promise<void> };

/** Calls the observer safely (a throw or a rejected promise is ignored). */
function notifyProgress(hooks: WorkflowRunHooks | undefined, progress: () => WorkflowProgress): void {
  if (!hooks?.onProgress) return;
  try {
    const pending = hooks.onProgress(progress());
    if (pending && typeof pending.catch === "function") pending.catch(() => {});
  } catch {
    // the run goes on
  }
}

const globalState = globalThis as unknown as { __propertyzentraRunning?: Set<string>; __propertyzentraCancel?: Set<string> };

function runningSet(): Set<string> {
  if (!globalState.__propertyzentraRunning) globalState.__propertyzentraRunning = new Set();
  return globalState.__propertyzentraRunning;
}

/** Workflow ids with a pending cancel request — checked between steps */
function cancelSet(): Set<string> {
  if (!globalState.__propertyzentraCancel) globalState.__propertyzentraCancel = new Set();
  return globalState.__propertyzentraCancel;
}

export type CancelOutcome = { state: "REQUESTED" | "CLOSED_STALE" | "NOT_RUNNING"; workflowId: string; runId?: string };

/**
 * Request cancellation of a running workflow (by workflow id or run id). The
 * current step finishes; remaining steps are skipped and the run ends CANCELLED.
 * A RUNNING row that is not executing in this process (crash / restart
 * leftover) is closed as CANCELLED directly.
 */
export async function requestWorkflowCancel(workflowIdOrRunId: string): Promise<CancelOutcome> {
  let workflowId = workflowIdOrRunId;
  if (!runningSet().has(workflowId)) {
    const run = await db.workflowRun.findUnique({ where: { id: workflowIdOrRunId }, select: { workflowId: true } });
    if (run) workflowId = run.workflowId;
  }
  if (runningSet().has(workflowId)) {
    cancelSet().add(workflowId);
    return { state: "REQUESTED", workflowId };
  }
  const stale = await db.workflowRun.findFirst({ where: { workflowId, status: "RUNNING" }, orderBy: { startedAt: "desc" } });
  if (!stale) return { state: "NOT_RUNNING", workflowId };
  const logs = parseList<RunLog>(stale.logs);
  logs.push({ ts: new Date().toISOString(), agentKey: "orchestrator", level: "WARN", message: "Run cancelled — it was no longer executing (stale RUNNING record)" });
  await db.workflowRun.update({
    where: { id: stale.id },
    data: { status: "CANCELLED", finishedAt: new Date(), durationMs: Date.now() - stale.startedAt.getTime(), summary: "Cancelled (stale run)", logs: JSON.stringify(logs) },
  });
  return { state: "CLOSED_STALE", workflowId, runId: stale.id };
}

type StuckRun = { id: string; startedAt: Date; logs: string | null; workflowId: string };

async function closeInterruptedRun(store: WorkflowRunStore, run: StuckRun, now: Date): Promise<void> {
  const logs = parseList<RunLog>(run.logs);
  logs.push({ ts: now.toISOString(), agentKey: "orchestrator", level: "ERROR", message: "Run interrupted — the server stopped before it finished" });
  await store.workflowRun.update({
    where: { id: run.id },
    data: { status: "FAILED", finishedAt: now, durationMs: now.getTime() - run.startedAt.getTime(), summary: "Interrupted (server restarted)", error: "Interrupted — the server stopped before the run finished", logs: JSON.stringify(logs) },
  });
}

/**
 * Close stale RUNNING rows left by a stopped server, plus stale copilots.
 * Runs from the scheduler tick, so it must never close a live run owned by
 * another instance; each workflow's own timeout and grace window are the guard.
 */
export async function recoverInterruptedRuns(now = new Date()): Promise<number> {
  const stuck = await db.workflowRun.findMany({
    where: { status: "RUNNING" },
    select: { id: true, startedAt: true, logs: true, workflowId: true, workflow: { select: { timeoutMinutes: true } } },
  });
  const stale = stuck.filter((run) => !runningSet().has(run.workflowId) && isWorkflowRunStale(run.startedAt, now, run.workflow?.timeoutMinutes));
  for (const run of stale) {
    await closeInterruptedRun(db, run, now);
  }
  const staleAgentBefore = new Date(now.getTime() - AI_AGENT_STALE_AFTER_MS);
  await db.aiAgent.updateMany({ where: { status: "RUNNING", updatedAt: { lt: staleAgentBefore } }, data: { status: "IDLE" } });
  if (stale.length > 0) {
    await db.systemLog.create({ data: { level: "WARN", source: "scheduler", action: "recover", message: `Closed ${stale.length} stale workflow run(s)` } }).catch(() => {});
  }
  return stale.length;
}

/**
 * True when this workflow has a live RUNNING row in any process. Cron ticks
 * run in fresh instances, so the DB is the cross-instance source of truth.
 */
export async function hasActiveWorkflowRun(workflowId: string, now = new Date()): Promise<boolean> {
  if (runningSet().has(workflowId)) return true;
  const active = await db.workflowRun.findFirst({
    where: { workflowId, status: "RUNNING" },
    orderBy: { startedAt: "desc" },
    select: { startedAt: true, workflow: { select: { timeoutMinutes: true } } },
  });
  return Boolean(active && !isWorkflowRunStale(active.startedAt, now, active.workflow?.timeoutMinutes));
}

/**
 * Atomically claim a due scheduled occurrence by moving nextRunAt forward.
 * Returns false when it is not due (any more) — another tick already took it.
 */
export async function claimScheduledRun(workflowId: string, now = new Date()): Promise<boolean> {
  const workflow = await db.workflow.findUnique({ where: { id: workflowId }, select: { intervalMinutes: true } });
  if (!workflow?.intervalMinutes) return false;
  const { count } = await db.workflow.updateMany({
    where: { id: workflowId, status: "ACTIVE", trigger: "SCHEDULE", nextRunAt: { lte: now } },
    data: { nextRunAt: new Date(now.getTime() + workflow.intervalMinutes * 60000) },
  });
  return count === 1;
}

export function isWorkflowRunning(workflowId: string): boolean {
  return runningSet().has(workflowId);
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** One step with a time limit and one retry for failures that may be temporary. */
async function runStep(
  step: { agentKey: string; params?: Record<string, unknown> },
  logs: RunLog[],
  deadlineAt: number,
): Promise<number> {
  const attempt = () => {
    const remaining = remainingWorkflowRunMs(deadlineAt);
    if (remaining <= 0) {
      return Promise.reject(new Error("Workflow timed out before the next step attempt"));
    }
    const limit = Math.min(STEP_TIMEOUT_MS, remaining);
    let timer: ReturnType<typeof setTimeout> | undefined;
    const timeout = new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new Error(`Step timed out after ${Math.ceil(limit / 60000)} minutes`)), limit);
    });
    return Promise.race([runAgent(step.agentKey, step.params ?? {}, logs), timeout]).finally(() => clearTimeout(timer));
  };
  try {
    return await attempt();
  } catch (e) {
    const msg = errorMessage(e, "unknown error");
    if (NON_RETRYABLE.test(msg) || /timed out/.test(msg)) throw e;
    if (remainingWorkflowRunMs(deadlineAt) <= STEP_RETRY_DELAY_MS) throw new Error("Workflow timed out before retry");
    logs.push({ ts: new Date().toISOString(), agentKey: "orchestrator", level: "WARN", message: `Step ${step.agentKey} failed (${msg}) — retrying once in ${STEP_RETRY_DELAY_MS / 1000}s` });
    await sleep(STEP_RETRY_DELAY_MS);
    return attempt();
  }
}

/**
 * Start a workflow run: checks and creates the run row atomically now, executes
 * the steps in the background. `done` settles with the outcome.
 */
export async function startWorkflowRun(
  workflowId: string,
  trigger: "MANUAL" | "SCHEDULE" = "MANUAL",
  hooks?: WorkflowRunHooks,
  options: WorkflowRunOptions = {},
): Promise<{ runId: string; workflowName: string; done: Promise<WorkflowRunResult> }> {
  const set = runningSet();
  if (set.has(workflowId)) throw new Error("This workflow is already running — wait for the current run to finish");
  const preflight = await db.workflow.findUnique({ where: { id: workflowId }, select: { status: true, steps: true } });
  const planned = preflight ? parseList<{ agentKey: string }>(preflight.steps) : [];
  const knownAgents = preflight
    ? new Set((await db.aiAgent.findMany({ where: { key: { in: planned.map((step) => step.agentKey) } }, select: { key: true } })).map((row) => row.key))
    : new Set<string>();
  const missingAgent = planned.find((step) => !knownAgents.has(step.agentKey));
  const gate = await runPipeline<null>([
    () => preflight ? ok(null) : fail("input", "WORKFLOW_NOT_FOUND", "Workflow not found", "misconfigured", 404),
    () => preflight?.status === "ACTIVE" ? ok(null) : fail("config", "WORKFLOW_PAUSED", "Workflow is paused", "disabled", 400),
    () => missingAgent ? fail("config", "WORKFLOW_AGENT_MISSING", `Unknown copilot key "${missingAgent.agentKey}" in this workflow`, "misconfigured", 400) : ok(null),
    async () => {
      if (trigger !== "SCHEDULE" || shouldStartInProcessScheduler()) return ok(null);
      const statuses = await readComponentStatuses();
      return statuses["scheduler:worker"]?.enabled === false
        ? fail("config", "SCHEDULER_DISABLED", "Scheduler switch is OFF — scheduled workflow runs will not start.", "disabled", 503)
        : ok(null);
    },
    async () => {
      if (!planned.some((step) => isLlmAgent(step.agentKey))) return ok(null);
      const readiness = await checkAiReadiness();
      return readiness.ok ? ok(null) : fail("config", "AI_NOT_READY", readiness.message, "misconfigured", 503);
    },
  ]);
  if (!gate.ok) throw new ServiceError(gate.message, gate.httpStatus, { stage: gate.stage, code: gate.code, stageStatus: gate.status, component: "workflows", recordStatus: gate.code === "SCHEDULER_DISABLED" || gate.code === "AI_NOT_READY" });
  set.add(workflowId);
  let created: { workflow: NonNullable<Awaited<ReturnType<typeof db.workflow.findUnique>>>; run: { id: string; startedAt: Date } };
  try {
    const now = new Date();
    created = await db.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`workflow-start:${workflowId}`}))`;
      const workflow = await tx.workflow.findUnique({ where: { id: workflowId } });
      if (!workflow) throw new Error("Workflow not found");
      if (workflow.status !== "ACTIVE") throw new Error("Workflow is paused");
      const active = await tx.workflowRun.findFirst({
        where: { workflowId, status: "RUNNING" },
        orderBy: { startedAt: "desc" },
        select: { id: true, startedAt: true, logs: true, workflowId: true },
      });
      if (active) {
        if (!isWorkflowRunStale(active.startedAt, now, workflow.timeoutMinutes)) {
          throw new Error("This workflow is already running — wait for the current run to finish");
        }
        await closeInterruptedRun(tx, active, now);
      }
      const run = await tx.workflowRun.create({ data: { workflowId, status: "RUNNING", trigger } });
      return { workflow, run };
    });
  } catch (e) {
    set.delete(workflowId);
    throw e;
  }
  const { workflow, run } = created;
  const cancelSetForRun = cancelSet();
  cancelSetForRun.delete(workflowId); // drop requests made before this run existed
  const deadlineAt = workflowRunDeadline(run.startedAt, workflow.timeoutMinutes, options.maxRuntimeMs);

  const execute = async (): Promise<WorkflowRunResult> => {
    try {
      const logs: RunLog[] = [];
      const steps = parseList<{ agentKey: string; params?: Record<string, unknown> }>(workflow.steps);
      const states: WorkflowStepState[] = steps.map(() => "pending");
      let items = 0;
      const progress = () => notifyProgress(hooks, () => ({ runId: run.id, steps: steps.map((step, i) => ({ agentKey: step.agentKey, state: states[i] })), items, logs: logs.slice(-10) }));
      if (hooks?.onProgress) {
        // journal lines (the copilots' own included) are progress too
        const append = logs.push.bind(logs);
        logs.push = (...entries: RunLog[]) => {
          const length = append(...entries);
          progress();
          return length;
        };
      }
      logs.push({ ts: new Date().toISOString(), agentKey: "orchestrator", level: "INFO", message: `Workflow "${workflow.name}" started (${trigger})` });

      let failures = 0;
      let firstError: string | undefined;
      let executed = 0;
      let cancelled = false;
      let timedOut = false;

      for (const [index, step] of steps.entries()) {
        if (!cancelSetForRun.has(workflowId)) {
          const current = await db.workflowRun.findUnique({ where: { id: run.id }, select: { status: true } }).catch(() => null);
          if (current?.status === "CANCELLED") cancelSetForRun.add(workflowId);
        }
        if (cancelSetForRun.has(workflowId)) {
          cancelled = true;
          for (let i = index; i < steps.length; i++) states[i] = "skipped";
          logs.push({ ts: new Date().toISOString(), agentKey: "orchestrator", level: "WARN", message: `Run cancelled by request — ${steps.length - executed} remaining step(s) skipped` });
          break;
        }
        if (remainingWorkflowRunMs(deadlineAt) <= 0) {
          timedOut = true;
          for (let i = index; i < steps.length; i++) states[i] = "skipped";
          const msg = "Workflow timed out before the next step";
          firstError = firstError ?? msg;
          logs.push({ ts: new Date().toISOString(), agentKey: "orchestrator", level: "ERROR", message: msg });
          break;
        }
        executed++;
        states[index] = "running";
        progress();
        try {
          items += await runStep(step, logs, deadlineAt);
          states[index] = "done";
        } catch (e) {
          failures++;
          states[index] = "failed";
          const msg = errorMessage(e, "unknown error");
          firstError = firstError ?? `${step.agentKey}: ${msg}`;
          if (/timed out/.test(msg)) logs.push({ ts: new Date().toISOString(), agentKey: step.agentKey, level: "ERROR", message: msg });
        }
        progress();
        // progress is saved after every step, so an interrupted run shows where it stopped
        await db.workflowRun.update({ where: { id: run.id }, data: { itemsCreated: items, logs: JSON.stringify(logs) } }).catch(() => {});
      }

      const status = cancelled
        ? "CANCELLED"
        : timedOut
          ? failures === steps.length || executed === 0 ? "FAILED" : "PARTIAL"
          : failures === 0 ? "SUCCESS" : failures === steps.length ? "FAILED" : "PARTIAL";
      const durationMs = Date.now() - run.startedAt.getTime();
      const summary = cancelled
        ? `${items} item(s) produced · cancelled after ${executed}/${steps.length} steps (${executed - failures} ok)`
        : timedOut
          ? `${items} item(s) produced · timed out after ${executed}/${steps.length} steps (${steps.length - executed} skipped)`
          : `${items} item(s) produced · ${steps.length - failures}/${steps.length} steps ok`;

      await db.workflowRun.update({
        where: { id: run.id },
        data: { status, finishedAt: new Date(), durationMs, itemsCreated: items, summary, error: firstError, logs: JSON.stringify(logs) },
      });

      // scheduled runs already moved nextRunAt forward when they were claimed
      if (trigger === "MANUAL") {
        const nextRunAt = workflow.trigger === "SCHEDULE" && workflow.intervalMinutes && workflow.status === "ACTIVE"
          ? new Date(Date.now() + workflow.intervalMinutes * 60000)
          : null;
        await db.workflow.update({ where: { id: workflowId }, data: { lastRunAt: new Date(), nextRunAt } });
      } else {
        await db.workflow.update({ where: { id: workflowId }, data: { lastRunAt: new Date() } });
      }

      await db.systemLog.create({
        data: {
          level: status === "FAILED" ? "ERROR" : status === "CANCELLED" ? "WARN" : "INFO",
          source: "scheduler",
          action: "workflow_run",
          message: `Workflow "${workflow.name}" ${trigger.toLowerCase()} run ${status.toLowerCase()}: ${summary}`,
          meta: JSON.stringify({ runId: run.id, items }),
        },
      });

      // Surface workflow failures to admins (never silent).
      if (status === "FAILED" || status === "PARTIAL") {
        await notifyAdmins(
          `Workflow "${workflow.name}" finished with status ${status}`,
          firstError ?? summary,
          "/admin/workflows"
        );
      }

      return { id: run.id, status, itemsCreated: items, summary, error: firstError };
    } finally {
      set.delete(workflowId);
      cancelSetForRun.delete(workflowId);
    }
  };

  return { runId: run.id, workflowName: workflow.name, done: execute() };
}

/**
 * Execute a workflow and wait for the outcome: each step runs a real copilot;
 * results are journalled.
 */
export async function runWorkflow(workflowId: string, trigger: "MANUAL" | "SCHEDULE" = "MANUAL"): Promise<WorkflowRunResult> {
  const { done } = await startWorkflowRun(workflowId, trigger);
  return done;
}
