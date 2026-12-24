/**
 * [INPUT]: no runtime dependencies; pure AI wire-protocol contract
 * [OUTPUT]: exports AiWireProtocol, GatewayFlavor, AiCompletionUsage
 * [POS]: lowest layer of src/lib/ai/contracts; shared by gateway adapters, wire adapters and runtime without importing runtime modules
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */

/** Wire protocols supported by the current adapters. */
export type AiWireProtocol = "openai" | "anthropic" | "cloudflare-workers-ai";

/** Gateway-facing alias kept for existing gateway callers. */
export type GatewayFlavor = AiWireProtocol;

export type AiCompletionUsage = {
  promptTokens: number;
  completionTokens: number;
  estimated: boolean;
  /** prompt tokens the provider read from its prompt cache (part of promptTokens; absent when not reported) */
  cachedTokens?: number;
};
