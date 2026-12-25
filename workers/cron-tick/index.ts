/**
 * [INPUT]: depends on Cloudflare ScheduledController/ExecutionContext types, Worker secrets CRON_SECRET and JOB_TICK_URL, and SCHEDULER_TICK_ENABLED var
 * [OUTPUT]: default Worker scheduled handler; POSTs authenticated ticks to /api/jobs/tick, adding ?run=scheduler for the every-minute trigger when enabled
 * [POS]: Cloudflare Cron boundary under workers/cron-tick; calls the protected Vercel route and never executes business logic itself
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */

/// <reference types="@cloudflare/workers-types" />

export interface Env {
  CRON_SECRET: string;
  JOB_TICK_URL?: string;
  SCHEDULER_TICK_ENABLED?: string;
}

const DEFAULT_JOB_TICK_URL = "https://propertyzentra.vercel.app/api/jobs/tick";
const SCHEDULER_CRON = "* * * * *";

function endpointFor(base: string, cron: string): string {
  if (cron !== SCHEDULER_CRON) return base;
  const url = new URL(base);
  url.searchParams.set("run", "scheduler");
  return url.toString();
}

const worker = {
  async scheduled(controller: ScheduledController, env: Env, ctx: ExecutionContext): Promise<void> {
    const secret = (env.CRON_SECRET ?? "").trim();
    const base = (env.JOB_TICK_URL ?? DEFAULT_JOB_TICK_URL).trim();
    if (!secret) {
      console.error("CRON_SECRET is missing");
      return;
    }
    const cron = controller.cron ?? "";
    if (cron === SCHEDULER_CRON && env.SCHEDULER_TICK_ENABLED !== "true") return;
    const url = endpointFor(base, cron);

    ctx.waitUntil(
      fetch(url, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${secret}`,
          "User-Agent": "propertyzentra-cron/1.0",
          // Lets the app report the real Worker switch state without guessing from repo files.
          "X-Scheduler-Enabled": env.SCHEDULER_TICK_ENABLED === "true" ? "true" : "false",
        },
      }).then(async (response) => {
        if (!response.ok) console.error(`job tick failed: ${response.status} ${await response.text()}`);
      }).catch((error) => {
        console.error("job tick request failed", error);
      }),
    );
  },
};

export default worker;
