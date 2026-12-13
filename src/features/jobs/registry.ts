/**
 * [INPUT]: depends on the React-free job contract in ./types
 * [OUTPUT]: exports JOB_HANDLERS, the approved job handler registry
 * [POS]: safe extension point of src/features/jobs; only owner-approved jobs are added here
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */
import type { JobHandler } from "./types";

/**
 * Approved handlers only.
 *
 * No job is added here without the owner-approved decision recorded in
 * docs/CRON-JOB-DECISIONS.md and docs/REMAINING-TASKS.md.
 */
export const JOB_HANDLERS: Readonly<Record<string, JobHandler>> = Object.freeze({});

export function hasJobHandler(jobKey: string): boolean {
  return Object.prototype.hasOwnProperty.call(JOB_HANDLERS, jobKey);
}
