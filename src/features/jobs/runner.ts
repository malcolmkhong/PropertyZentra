/**
 * [INPUT]: depends on Prisma AiJobLedger and the approved handler registry
 * [OUTPUT]: exports runDueJobs, which claims due jobs atomically and executes registered handlers
 * [POS]: execution core of src/features/jobs; the cron route calls only this boundary
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */
import { db } from "@/lib/core/db";
import { JOB_HANDLERS } from "./registry";
import type { JobHandler, JobRecord, RunDueJobsResult } from "./types";

const MAX_DUE_JOBS = 20;
const MAX_ATTEMPTS = 3;

function parsePayload(raw: string | null): unknown {
  if (!raw) return null;
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

function retryDelayMs(attempts: number): number {
  return Math.min(15 * 60_000, 60_000 * attempts);
}

async function finish(
  store: any,
  job: JobRecord,
  status: "SUCCESS" | "PENDING" | "DEAD_LETTER",
  error: string | null,
): Promise<void> {
  const attempts = status === "SUCCESS" ? job.attempts : job.attempts + 1;
  const nextRunAfter = status === "PENDING" ? new Date(Date.now() + retryDelayMs(attempts)) : new Date();
  await store.update({
    where: { id: job.id },
    data: {
      status,
      attempts,
      error,
      runAfter: nextRunAfter,
    },
  });
}

export async function runDueJobs(
  handlers: Readonly<Record<string, JobHandler>> = JOB_HANDLERS,
  now = new Date(),
): Promise<RunDueJobsResult> {
  const result: RunDueJobsResult = { claimed: 0, succeeded: 0, retried: 0, deadLettered: 0, notes: [] };
  const store = (db as unknown as { aiJobLedger?: any }).aiJobLedger;
  if (!store) {
    result.notes.push("AiJobLedger table is unavailable.");
    return result;
  }

  // Reap jobs abandoned in RUNNING by a crashed or restarted instance so they can be retried.
  const staleBefore = new Date(now.getTime() - 10 * 60_000);
  const reaped = await store.updateMany({
    where: { status: "RUNNING", updatedAt: { lt: staleBefore } },
    data: { status: "PENDING", runAfter: now, error: "Recovered from stale RUNNING state" },
  });
  if (reaped.count > 0) result.notes.push(`Recovered ${reaped.count} stale running job(s).`);

  const due = await store.findMany({
    where: { status: "PENDING", runAfter: { lte: now } },
    orderBy: { runAfter: "asc" },
    take: MAX_DUE_JOBS,
  }) as JobRecord[];

  for (const job of due) {
    const claim = await store.updateMany({
      where: { id: job.id, status: "PENDING" },
      data: { status: "RUNNING" },
    });
    if (claim.count !== 1) continue;
    result.claimed += 1;

    const handler = Object.prototype.hasOwnProperty.call(handlers, job.jobKey) ? handlers[job.jobKey] : undefined;
    if (!handler) {
      await finish(store, job, "DEAD_LETTER", `No approved handler for job key ${job.jobKey}`);
      result.deadLettered += 1;
      result.notes.push(`Dead-lettered ${job.jobKey}: no approved handler.`);
      continue;
    }

    try {
      const outcome = await handler({ job, payload: parsePayload(job.payload) });
      await finish(store, job, "SUCCESS", null);
      result.succeeded += 1;
      if (outcome?.note) result.notes.push(outcome.note);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      const nextStatus = job.attempts + 1 >= MAX_ATTEMPTS ? "DEAD_LETTER" : "PENDING";
      await finish(store, job, nextStatus, message);
      if (nextStatus === "DEAD_LETTER") {
        result.deadLettered += 1;
        result.notes.push(`Dead-lettered ${job.jobKey} after ${job.attempts + 1} attempts.`);
      } else {
        result.retried += 1;
        result.notes.push(`Retry scheduled for ${job.jobKey}.`);
      }
    }
  }

  return result;
}
