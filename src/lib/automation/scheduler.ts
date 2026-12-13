/**
 * Background scheduler — every 60 seconds: runs due SCHEDULE workflows,
 * publishes blog posts whose scheduled time has passed and sends the new-match
 * notifications of listings that became ACTIVE (services/new-match-queue.ts).
 * Started from instrumentation.ts (Node runtime only).
 */
import { db } from "@/lib/core/db";
import { claimScheduledRun, isWorkflowRunning, recoverInterruptedRuns, startWorkflowRun } from "@/lib/automation/engine";
import { publishDueScheduledPosts } from "@/lib/services/blog";
import { drainNewMatchQueue } from "@/lib/services/new-match-queue";
import { errorMessage } from "@/lib/core/api-client";
import { runAppointmentLifecycleTick } from "@/lib/services/appointment-lifecycle";
import { pruneTomTomCache } from "@/lib/map/tomtom/server";
import { pruneTrafficFeedCache } from "@/lib/map/traffic-feed";

function logSchedulerError(message: string): void {
  db.systemLog.create({ data: { level: "ERROR", source: "scheduler", action: "run", message } }).catch(() => {});
}

const globalState = globalThis as unknown as { __propertyzentraScheduler?: boolean };

export function startScheduler() {
  if (globalState.__propertyzentraScheduler) return;
  globalState.__propertyzentraScheduler = true;

  let ticks = 0;
  const tick = async () => {
    ticks++;
    try {
      const due = await db.workflow.findMany({
        where: { status: "ACTIVE", trigger: "SCHEDULE", nextRunAt: { lte: new Date() } },
        take: 2,
      });
      for (const w of due) {
        // claim first: moves nextRunAt forward so this occurrence is taken exactly once
        if (!(await claimScheduledRun(w.id))) continue;
        if (isWorkflowRunning(w.id)) {
          await db.systemLog
            .create({ data: { level: "INFO", source: "scheduler", action: "skip", message: `Scheduled run of "${w.name}" skipped — the previous run is still going` } })
            .catch(() => {});
          continue;
        }
        try {
          const { done } = await startWorkflowRun(w.id, "SCHEDULE");
          done.catch((e) => logSchedulerError(`Scheduled run failed for "${w.name}": ${errorMessage(e, "unknown")}`));
        } catch (e) {
          logSchedulerError(`Scheduled run failed for "${w.name}": ${errorMessage(e, "unknown")}`);
        }
      }
      try {
        await publishDueScheduledPosts();
      } catch (e) {
        logSchedulerError(`Scheduled blog publishing failed: ${errorMessage(e, "unknown")}`);
      }
      try {
        // listings that became ACTIVE since the last tick → saved-search new-match notifications
        await drainNewMatchQueue();
      } catch (e) {
        logSchedulerError(`New-match notifications failed: ${errorMessage(e, "unknown")}`);
      }
      try {
        // viewings: 24h expiry, 24h/2h reminders, and 15-minute no-show marking
        await runAppointmentLifecycleTick();
      } catch (e) {
        logSchedulerError(`Appointment lifecycle tick failed: ${errorMessage(e, "unknown")}`);
      }
      // heartbeat every 15 minutes to keep the log meaningful without spam
      if (ticks % 15 === 1) {
        await db.systemLog
          .create({
            data: {
              level: "INFO",
              source: "scheduler",
              action: "tick",
              message: due.length
                ? `Scheduler tick: ${due.length} workflow(s) due — executing`
                : "Scheduler tick: no due workflows",
            },
          })
          .catch(() => {});
      }
      // 90-day chat retention: purge old messages + empty sessions daily (every 1440 ticks)
      if (ticks % 1440 === 7) {
        const cutoff = new Date(Date.now() - 90 * 24 * 3600 * 1000);
        try {
          const oldSessions = await db.chatSession.findMany({ where: { lastMessageAt: { lt: cutoff } }, select: { id: true } });
          await db.chatMessage.deleteMany({ where: { sessionId: { in: oldSessions.map((s) => s.id) } } });
          await db.chatSession.deleteMany({ where: { id: { in: oldSessions.map((s) => s.id) } } });
        } catch {
          // retention is best-effort
        }
      }
      // TomTom map caches: drop expired shared rows hourly (every 60 ticks).
      // Traffic observations are intentionally kept for business insight.
      if (ticks % 60 === 13) {
        try {
          const pruned = await pruneTomTomCache();
          const trafficPruned = await pruneTrafficFeedCache();
          const total = pruned + trafficPruned;
          if (total > 0) {
            await db.systemLog
              .create({
                data: { level: "INFO", source: "scheduler", action: "tick", message: `Pruned ${total} expired map cache row(s)` },
              })
              .catch(() => {});
          }
        } catch (e) {
          logSchedulerError(`Map cache prune failed: ${errorMessage(e, "unknown")}`);
        }
      }
    } catch {
      // scheduler must never crash the process
    }
  };

  recoverInterruptedRuns().catch(() => {});
  setTimeout(tick, 10000);
  setInterval(tick, 60000);
}
