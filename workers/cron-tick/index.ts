/**
 * Cloudflare Worker Cron caller for PropertyZentra job ticks.
 *
 * The Worker holds CRON_SECRET as a secret and calls the protected Vercel route.
 * It does not execute business logic; the app registry owns handlers.
 */

/// <reference types="@cloudflare/workers-types" />

export interface Env {
  CRON_SECRET: string;
  JOB_TICK_URL?: string;
}

const DEFAULT_JOB_TICK_URL = "https://propertyzentra.vercel.app/api/jobs/tick";

const worker = {
  async scheduled(_controller: ScheduledController, env: Env, ctx: ExecutionContext): Promise<void> {
    const secret = (env.CRON_SECRET ?? "").trim();
    const url = (env.JOB_TICK_URL ?? DEFAULT_JOB_TICK_URL).trim();
    if (!secret) {
      console.error("CRON_SECRET is missing");
      return;
    }

    ctx.waitUntil(
      fetch(url, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${secret}`,
          "User-Agent": "propertyzentra-cron/1.0",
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
