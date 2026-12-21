/**
 * [INPUT]: depends on Prisma AiJobLedger and the Malaysia calendar date helper
 * [OUTPUT]: exports ensureApprovedRecurringJobs, which enqueues one idempotent ledger row per approved job per Malaysia day at its approved run time
 * [POS]: cron entry support for src/features/jobs; tick creates due recurring rows for approved handlers without changing the trigger
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */
import { db } from "@/lib/core/db";
import { malaysiaIsoDate } from "@/lib/core/format";

type RecurringJobDefinition = {
  jobKey: string;
  scopeFor: (now: Date) => string;
  /** Optional approved Malaysia-time run instant for the job's daily scope. */
  runAfterFor?: (now: Date) => Date;
};

function malaysiaInstant(now: Date, time: string): Date {
  return new Date(`${malaysiaIsoDate(now)}T${time}:00+08:00`);
}

/** Only jobs approved in docs/CRON-JOB-DECISIONS.md belong here. */
const APPROVED_RECURRING_JOBS: readonly RecurringJobDefinition[] = Object.freeze([
  {
    jobKey: "CHAT_ARCHIVE_RETENTION",
    scopeFor: (now) => `CHAT_ARCHIVE_RETENTION:${malaysiaIsoDate(now)}`,
  },
  {
    jobKey: "DATA_GOVERNANCE_RETENTION",
    scopeFor: (now) => `DATA_GOVERNANCE_RETENTION:${malaysiaIsoDate(now)}`,
    runAfterFor: (now) => malaysiaInstant(now, "03:30"),
  },
]);

export async function ensureApprovedRecurringJobs(now = new Date()): Promise<string[]> {
  const created: string[] = [];
  for (const definition of APPROVED_RECURRING_JOBS) {
    const scope = definition.scopeFor(now);
    const inserted = await db.$transaction(async (tx) => {
      // Serialize enqueue per job/scope across instances so a cron race cannot create duplicates.
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`${definition.jobKey}:${scope}`}))`;
      const existing = await tx.aiJobLedger.findFirst({
        where: { jobKey: definition.jobKey, scope },
        select: { id: true },
      });
      if (existing) return false;
      await tx.aiJobLedger.create({
        data: {
          jobKey: definition.jobKey,
          scope,
          status: "PENDING",
          runAfter: definition.runAfterFor ? definition.runAfterFor(now) : now,
        },
      });
      return true;
    });
    if (inserted) created.push(definition.jobKey);
  }
  return created;
}
