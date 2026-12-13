/**
 * [INPUT]: depends on the server-only aggregation service and the payload contracts in this folder
 * [OUTPUT]: exports the public owner-analytics service API
 * [POS]: single entry point for src/features/owner-analytics consumers
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */
export * from "./types";
export * from "./aggregate";
