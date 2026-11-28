/**
 * Background scheduler — runs due SCHEDULE workflows every 60 seconds.
 * Started from instrumentation.ts (Node runtime only).
 */
import { db } from "@/lib/db";
import { runWorkflow } from "@/lib/automation/engine";

const g = globalThis as unknown as { __rumahiqScheduler?: boolean };

export function startScheduler() {
  if (g.__rumahiqScheduler) return;
  g.__rumahiqScheduler = true;

  let ticks = 0;
  const tick = async () => {
    ticks++;
    try {
      const due = await db.workflow.findMany({
        where: { status: "ACTIVE", trigger: "SCHEDULE", nextRunAt: { lte: new Date() } },
        take: 2,
      });
      for (const w of due) {
        runWorkflow(w.id, "SCHEDULE").catch((e) => {
          db.systemLog
            .create({
              data: {
                level: "ERROR",
                source: "scheduler",
                action: "run",
                message: `Scheduled run failed for "${w.name}": ${e instanceof Error ? e.message : "unknown"}`,
              },
            })
            .catch(() => {});
        });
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
    } catch {
      // scheduler must never crash the process
    }
  };

  setTimeout(tick, 10000);
  setInterval(tick, 60000);
}
