/**
 * [INPUT]: depends on the cron Bearer secret, ensureApprovedRecurringJobs/runDueJobs from @/features/jobs, and runSchedulerTick from @/lib/automation/scheduler
 * [OUTPUT]: POST /api/jobs/tick — authenticated cron trigger; default mode enqueues daily approved jobs and runs due jobs, ?run=scheduler runs one automation scheduler tick
 * [POS]: protected Cloudflare Cron entry point; never accepts public callers. Only ?run=scheduler reads and records the Worker switch state; daily ticks never overwrite scheduler status.
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */
import { NextRequest, NextResponse, after } from "next/server";
import { ensureApprovedRecurringJobs, runDueJobs } from "@/features/jobs";
import { runSchedulerTick } from "@/lib/automation/scheduler";
import { recordComponentStatus } from "@/lib/core/validation";

export const dynamic = "force-dynamic";
export const maxDuration = 300;
/** Leave margin under maxDuration for response work and admin notifications. */
const SCHEDULER_WORKFLOW_BUDGET_MS = 240_000;

/** Cloudflare Worker Cron calls this route with Bearer CRON_SECRET. */
export async function POST(req: NextRequest) {
  const secret = (process.env.CRON_SECRET ?? "").trim();
  const auth = req.headers.get("authorization") ?? "";
  if (!secret || auth !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const run = req.nextUrl.searchParams.get("run");
  if (run && run !== "scheduler") {
    return NextResponse.json({ error: "Unknown cron run mode" }, { status: 400 });
  }

  try {
    if (run === "scheduler") {
      const schedulerSwitch = req.headers.get("x-scheduler-enabled");
      const switchKnown = schedulerSwitch === "true" || schedulerSwitch === "false";
      if (switchKnown) {
        const enabled = schedulerSwitch === "true";
        await recordComponentStatus({
          id: "scheduler:worker", area: "Automation", label: "Scheduler switch", stage: "config", enabled,
          status: enabled ? "unknown" : "disabled",
          message: enabled ? "Scheduler switch is ON; waiting for a scheduler tick." : "Scheduler switch is OFF (SCHEDULER_TICK_ENABLED=false). Scheduled workflows will not start.",
        });
      }
      if (schedulerSwitch === "false") {
        return NextResponse.json({ ok: true, skipped: true, reason: "Scheduler switch is OFF (SCHEDULER_TICK_ENABLED=false)." });
      }
      const { background, ...scheduler } = await runSchedulerTick(new Date(), {
        workflowMaxRuntimeMs: SCHEDULER_WORKFLOW_BUDGET_MS,
      });
      const tickOk = scheduler.errors.length === 0;
      await recordComponentStatus({
        id: "scheduler:worker", area: "Automation", label: "Scheduler switch", stage: "config", enabled: true,
        status: tickOk ? "ok" : "failing",
        message: tickOk ? `Scheduler tick completed${scheduler.workflowsStarted ? ` — ${scheduler.workflowsStarted} workflow(s) started` : ""}.` : scheduler.errors.join("; ").slice(0, 400),
        details: { workflowsStarted: scheduler.workflowsStarted, blogPublished: scheduler.blogPublished, newMatchesNotified: scheduler.newMatchesNotified },
      });
      // Workflow executions started by the tick outlive this response; keep them
      // inside the function lifetime without blocking the cron reply.
      if (background.length > 0) {
        after(async () => {
          const settled = await Promise.allSettled(background);
          const failed = settled.filter((item) => item.status === "rejected").length;
          await recordComponentStatus({
            id: "background:scheduler_bg", area: "Background", label: "Scheduler background runs", stage: "background",
            status: failed > 0 ? "failing" : "ok",
            message: failed > 0 ? `${failed} background workflow run(s) failed.` : `${settled.length} background workflow run(s) settled.`,
          });
        });
      }
      return NextResponse.json({ ok: true, scheduler });
    }

    const enqueued = await ensureApprovedRecurringJobs();
    const result = await runDueJobs();
    const jobFailed = result.deadLettered > 0 || result.retried > 0;
    await recordComponentStatus({
      id: "jobs:retention", area: "Automation", label: "Daily retention jobs", stage: "background",
      status: jobFailed ? "failing" : "ok",
      message: jobFailed
        ? `Job tick: ${result.deadLettered} dead-lettered, ${result.retried} retried.`
        : `Job tick completed: ${result.succeeded} succeeded${enqueued.length ? `, ${enqueued.length} enqueued` : ""}.`,
      details: { claimed: result.claimed, succeeded: result.succeeded, retried: result.retried, deadLettered: result.deadLettered },
    });
    return NextResponse.json({ ok: true, enqueued, ...result });
  } catch (error) {
    console.error("POST /api/jobs/tick", error);
    await recordComponentStatus({
      id: run === "scheduler" ? "scheduler:worker" : "jobs:retention", area: "Automation",
      label: run === "scheduler" ? "Scheduler switch" : "Daily retention jobs", stage: "background",
      status: "failing", message: error instanceof Error ? error.message.slice(0, 300) : "Job tick failed.",
    });
    return NextResponse.json({ error: "Job tick failed" }, { status: 500 });
  }
}
