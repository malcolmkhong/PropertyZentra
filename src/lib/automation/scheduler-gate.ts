/**
 * [INPUT]: depends on no runtime modules; reads process environment flags and UTC clock minutes
 * [OUTPUT]: exports shouldStartInProcessScheduler(env?), heartbeat and map-prune timing helpers
 * [POS]: React-free scheduling boundary under src/lib/automation; instrumentation.ts, scheduler.ts and tests import it without loading Prisma or feature modules
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */

export const SCHEDULER_HEARTBEAT_MINUTES = 15;
export const SCHEDULER_PRUNE_UTC_MINUTE = 13;

export function shouldWriteSchedulerHeartbeat(now: Date): boolean {
  return now.getUTCMinutes() % SCHEDULER_HEARTBEAT_MINUTES === 0;
}

export function shouldPruneMapCaches(now: Date): boolean {
  return now.getUTCMinutes() === SCHEDULER_PRUNE_UTC_MINUTE;
}

/**
 * The in-process timer is correct for one long-running self-hosted Node server.
 * Local dev shares the configured database, so it never starts the timer.
 * Vercel Container instances stay alive for 5 minutes per request burst, so
 * each extra instance booting another timer multiplies CPU and DB work. Vercel
 * uses the protected cron tick instead; enable the Worker trigger only after
 * leaving Hobby Container (one always-warm 2 GB instance is 1,440 GB-hrs/month).
 */
export function shouldStartInProcessScheduler(env: NodeJS.ProcessEnv = process.env): boolean {
  if (env.NODE_ENV !== "production") return false;
  if ((env.VERCEL ?? "").trim() || (env.VERCEL_ENV ?? "").trim()) return false;
  return true;
}
