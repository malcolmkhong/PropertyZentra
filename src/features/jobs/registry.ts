/**
 * [INPUT]: depends on the React-free job contract in ./types and owner-approved feature handlers
 * [OUTPUT]: exports JOB_HANDLERS, the approved job handler registry
 * [POS]: safe extension point of src/features/jobs; only owner-approved jobs are added here
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */
import { runChatArchiveRetention, type ChatArchiveRetentionOptions } from "@/features/archive/retention";
import { runDataGovernanceRetention, type DataGovernanceRetentionOptions } from "@/features/data-retention";
import type { JobHandler } from "./types";

function retentionOptions(payload: unknown): ChatArchiveRetentionOptions {
  if (!payload || typeof payload !== "object") return {};
  const raw = payload as Record<string, unknown>;
  return {
    ...(typeof raw.cutoffDays === "number" || typeof raw.cutoffDays === "string" ? { cutoffDays: Number(raw.cutoffDays) } : {}),
    ...(typeof raw.archiveExpiryDays === "number" || typeof raw.archiveExpiryDays === "string" ? { archiveExpiryDays: Number(raw.archiveExpiryDays) } : {}),
    ...(typeof raw.batchSize === "number" || typeof raw.batchSize === "string" ? { batchSize: Number(raw.batchSize) } : {}),
  };
}

function dataGovernanceOptions(payload: unknown): DataGovernanceRetentionOptions {
  if (!payload || typeof payload !== "object") return {};
  const raw = payload as Record<string, unknown>;
  return {
    ...(typeof raw.batchSize === "number" || typeof raw.batchSize === "string" ? { batchSize: Number(raw.batchSize) } : {}),
    ...(typeof raw.maxBatches === "number" || typeof raw.maxBatches === "string" ? { maxBatches: Number(raw.maxBatches) } : {}),
  };
}

/**
 * Approved handlers only.
 *
 * No job is added here without the owner-approved decision recorded in
 * docs/CRON-JOB-DECISIONS.md and docs/REMAINING-TASKS.md.
 */
export const JOB_HANDLERS: Readonly<Record<string, JobHandler>> = Object.freeze({
  CHAT_ARCHIVE_RETENTION: async ({ payload }) => runChatArchiveRetention(retentionOptions(payload)),
  DATA_GOVERNANCE_RETENTION: async ({ payload }) => runDataGovernanceRetention(dataGovernanceOptions(payload)),
});

export function hasJobHandler(jobKey: string): boolean {
  return Object.prototype.hasOwnProperty.call(JOB_HANDLERS, jobKey);
}
