/**
 * [INPUT]: depends on the approved job registry and runDueJobs runner
 * [OUTPUT]: exports the public job execution API
 * [POS]: single entry point for src/features/jobs consumers
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */
export * from "./types";
export { JOB_HANDLERS, hasJobHandler } from "./registry";
export { runDueJobs } from "./runner";
