/**
 * [INPUT]: depends only on sibling contract modules
 * [OUTPUT]: exports protocol, gateway and runtime configuration contracts
 * [POS]: public barrel for the neutral src/lib/ai/contracts layer
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */
export * from "./protocol";
export * from "./gateway";
export * from "./runtime";
