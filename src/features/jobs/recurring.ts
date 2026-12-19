/**
 * [INPUT]: depends on Prisma AiJobLedger and the Malaysia calendar date helper
 * [OUTPUT]: exports ensureApprovedRecurringJobs, which enqueues one idempotent ledger row per approved job per Malaysia day
 * [POS]: cron entry support for src/features/jobs; tick creates due recurring rows for approved handlers without changing the trigger
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */
import { db } from "@/lib/core/db";
import { malaysiaIsoDate } from "@/lib/core/format";

type RecurringJobDefinition = {
  jobKey: string;
  scopeFor: (now: Date) => string;
};

/** Only jobs approved in docs/CRON-JOB-DECISIONS.md belong here. */
const APPROVED_RECURRING_JOBS: readonly RecurringJobDefinition[] = Object.freeze([
  {
    jobKey: "CHAT_ARCHIVE_RETENTION",
    scopeFor: (now) => `CHAT_ARCHIVE_RETENTION:${malaysiaIsoDate(now)}`,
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
          runAfter: now,
        },
      });
      return true;
    });
    if (inserted) created.push(definition.jobKey);
  }
  return created;
}
