/**
 * [INPUT]: depends on the server-only summary services in this folder
 * [OUTPUT]: exports the public chat-summary service API including admin inspection services
 * [POS]: single entry point for all src/features/chat-summary consumers
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */
export * from "./service";
export * from "./admin";
