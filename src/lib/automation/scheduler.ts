/**
 * [INPUT]: depends on Prisma db, automation engine claims and run helpers, scheduled blog publisher, new-match queue, appointment lifecycle tick, map cache pruners, and the scheduler gate
 * [OUTPUT]: exports SchedulerTickOptions, runSchedulerTick(), startScheduler(), and timing helpers; one tick runs due workflows, blog publishing, new matches, appointment lifecycle, stale recovery, heartbeat and hourly map pruning
 * [POS]: single automation tick shared by the self-hosted interval loop and the protected Cloudflare cron route; Vercel Container instances never start the timer, and the cron route may cap workflow runtime
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */
import { db } from "@/lib/core/db";
import { claimScheduledRun, hasActiveWorkflowRun, recoverInterruptedRuns, startWorkflowRun } from "@/lib/automation/engine";
import { publishDueScheduledPosts } from "@/lib/services/blog";
import { drainNewMatchQueue } from "@/lib/services/new-match-queue";
import { errorMessage } from "@/lib/core/api-client";
import { runAppointmentLifecycleTick, type LifecycleTickResult } from "@/lib/services/appointment-lifecycle";
import { pruneTomTomCache } from "@/lib/map/tomtom/server";
import { pruneTrafficFeedCache } from "@/lib/map/traffic-feed";
import {
  SCHEDULER_HEARTBEAT_MINUTES,
  SCHEDULER_PRUNE_UTC_MINUTE,
  shouldPruneMapCaches,
  shouldStartInProcessScheduler,
  shouldWriteSchedulerHeartbeat,
} from "@/lib/automation/scheduler-gate";

export { SCHEDULER_HEARTBEAT_MINUTES, SCHEDULER_PRUNE_UTC_MINUTE, shouldPruneMapCaches, shouldWriteSchedulerHeartbeat };

export type SchedulerTickResult = {
  now: string;
  workflowsStarted: number;
  workflowsSkipped: number;
  blogPublished: number;
  newMatchesNotified: number;
  appointments: LifecycleTickResult;
  prunedMapRows: number;
  errors: string[];
  /** Workflow executions that must finish after the cron response; never rejects. */
  background: Promise<void>[];
};

export type SchedulerTickOptions = {
  /** Maximum wall-clock runtime for workflow executions started by this tick. */
  workflowMaxRuntimeMs?: number;
};

function logSchedulerError(message: string): void {
  db.systemLog.create({ data: { level: "ERROR", source: "scheduler", action: "run", message } }).catch(() => {});
}

function captureError(result: SchedulerTickResult, label: string, error: unknown): void {
  const message = `${label}: ${errorMessage(error, "unknown")}`;
  result.errors.push(message);
  logSchedulerError(message);
}

async function maybeWriteHeartbeat(result: SchedulerTickResult, now: Date, dueCount: number): Promise<void> {
  try {
    const recent = await db.systemLog.findFirst({
      where: { source: "scheduler", action: "tick", createdAt: { gte: new Date(now.getTime() - 14 * 60_000) } },
      select: { id: true },
    });
    // Write immediately when no recent heartbeat exists (fresh start after deploy),
    // then keep the aligned 15-minute cadence.
    if (recent && !shouldWriteSchedulerHeartbeat(now)) return;
    await db.systemLog.create({
      data: {
        level: "INFO",
        source: "scheduler",
        action: "tick",
        message: dueCount
          ? `Scheduler tick: ${dueCount} workflow(s) due — executing`
          : "Scheduler tick: no due workflows",
      },
    });
  } catch (error) {
    captureError(result, "Scheduler heartbeat failed", error);
  }
}

async function maybePruneMapCaches(result: SchedulerTickResult, now: Date): Promise<void> {
  if (!shouldPruneMapCaches(now)) return;
  try {
    const pruned = await pruneTomTomCache();
    const trafficPruned = await pruneTrafficFeedCache();
    const total = pruned + trafficPruned;
    result.prunedMapRows = total;
    if (total > 0) {
      await db.systemLog.create({
        data: { level: "INFO", source: "scheduler", action: "tick", message: `Pruned ${total} expired map cache row(s)` },
      }).catch(() => {});
    }
  } catch (error) {
    captureError(result, "Map cache prune failed", error);
  }
}

/**
 * One stateless scheduler pass. Safe from overlapping cron invocations because
 * every mutation claims its row atomically before acting. Workflow executions
 * are returned in `background` so a route handler can keep them alive with after().
 */
export async function runSchedulerTick(
  now: Date = new Date(),
  options: SchedulerTickOptions = {},
): Promise<SchedulerTickResult> {
  const result: SchedulerTickResult = {
    now: now.toISOString(),
    workflowsStarted: 0,
    workflowsSkipped: 0,
    blogPublished: 0,
    newMatchesNotified: 0,
    appointments: { expired: 0, reminders24h: 0, reminders2h: 0, noShows: 0 },
    prunedMapRows: 0,
    errors: [],
    background: [],
  };

  try {
    await recoverInterruptedRuns(now);
  } catch (error) {
    captureError(result, "Workflow recovery failed", error);
  }

  let dueCount = 0;
  try {
    const due = await db.workflow.findMany({
      where: { status: "ACTIVE", trigger: "SCHEDULE", nextRunAt: { lte: now } },
      take: 2,
    });
    dueCount = due.length;
    for (const workflow of due) {
      // Claim first: moves nextRunAt forward so this occurrence is taken exactly once.
      if (!(await claimScheduledRun(workflow.id, now))) continue;
      if (await hasActiveWorkflowRun(workflow.id, now)) {
        result.workflowsSkipped += 1;
        await db.systemLog.create({
          data: {
            level: "INFO",
            source: "scheduler",
            action: "skip",
            message: `Scheduled run of "${workflow.name}" skipped — the previous run is still going`,
          },
        }).catch(() => {});
        continue;
      }
      try {
        const { done } = await startWorkflowRun(workflow.id, "SCHEDULE", undefined, {
          maxRuntimeMs: options.workflowMaxRuntimeMs,
        });
        result.workflowsStarted += 1;
        result.background.push(done.then(
          () => undefined,
          (error) => logSchedulerError(`Scheduled run failed for "${workflow.name}": ${errorMessage(error, "unknown")}`),
        ));
      } catch (error) {
        captureError(result, `Scheduled run failed for "${workflow.name}"`, error);
      }
    }
  } catch (error) {
    captureError(result, "Due workflow query failed", error);
  }

  try {
    result.blogPublished = await publishDueScheduledPosts(now);
  } catch (error) {
    captureError(result, "Scheduled blog publishing failed", error);
  }

  try {
    const matches = await drainNewMatchQueue(now);
    result.newMatchesNotified = matches?.notified ?? 0;
  } catch (error) {
    captureError(result, "New-match notifications failed", error);
  }

  try {
    result.appointments = await runAppointmentLifecycleTick(now);
  } catch (error) {
    captureError(result, "Appointment lifecycle tick failed", error);
  }

  await maybeWriteHeartbeat(result, now, dueCount);
  await maybePruneMapCaches(result, now);
  return result;
}

const globalState = globalThis as unknown as { __propertyzentraScheduler?: boolean };

/**
 * Start the self-hosted 60-second loop. Returns false on Vercel, local dev and
 * tests so Vercel Container cold-start fan-out never boots N timers.
 */
export function startScheduler(): boolean {
  if (!shouldStartInProcessScheduler()) return false;
  if (globalState.__propertyzentraScheduler) return true;
  globalState.__propertyzentraScheduler = true;

  let running = false;
  const tick = async () => {
    if (running) return;
    running = true;
    try {
      await runSchedulerTick();
    } catch {
      // scheduler must never crash the process
    } finally {
      running = false;
    }
  };

  setTimeout(() => { void tick(); }, 10000);
  setInterval(() => { void tick(); }, 60000);
  return true;
}
