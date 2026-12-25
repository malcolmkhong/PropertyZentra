/**
 * [INPUT]: depends on server-only knowledge services in this folder
 * [OUTPUT]: exports the public knowledge-base service API
 * [POS]: single entry point for all src/features/knowledge-base consumers
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */
export * from "./types";
export * from "./search";
export * from "./db-search";
export * from "./admin-workflow";
export * from "./admin-read";
export * from "./seed-docs";
