/**
 * [INPUT]: depends on the cron Bearer secret, ensureApprovedRecurringJobs/runDueJobs from @/features/jobs, and runSchedulerTick from @/lib/automation/scheduler
 * [OUTPUT]: POST /api/jobs/tick — authenticated cron trigger; default mode enqueues daily approved jobs and runs due jobs, ?run=scheduler runs one automation scheduler tick
 * [POS]: protected Cloudflare Cron entry point; never accepts public callers and never starts timers inside Vercel instances
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */
import { NextRequest, NextResponse, after } from "next/server";
import { ensureApprovedRecurringJobs, runDueJobs } from "@/features/jobs";
import { runSchedulerTick } from "@/lib/automation/scheduler";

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
      const { background, ...scheduler } = await runSchedulerTick(new Date(), {
        workflowMaxRuntimeMs: SCHEDULER_WORKFLOW_BUDGET_MS,
      });
      // Workflow executions started by the tick outlive this response; keep them
      // inside the function lifetime without blocking the cron reply.
      if (background.length > 0) {
        after(async () => {
          await Promise.allSettled(background);
        });
      }
      return NextResponse.json({ ok: true, scheduler });
    }

    const enqueued = await ensureApprovedRecurringJobs();
    const result = await runDueJobs();
    return NextResponse.json({ ok: true, enqueued, ...result });
  } catch (error) {
    console.error("POST /api/jobs/tick", error);
    return NextResponse.json({ error: "Job tick failed" }, { status: 500 });
  }
}
