/**
 * [INPUT]: depends on the neutral gateway contract in src/lib/ai/contracts/gateway
 * [OUTPUT]: re-exports GatewayAdapter, GatewayRoute, GatewayResolveInput and GatewayFlavor
 * [POS]: compatibility entry point for gateway types inside src/lib/ai/gateway; no environment access lives here
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */
export type {
  GatewayAdapter,
  GatewayResolveInput,
  GatewayRoute,
  GatewaySetupProblem,
} from "@/lib/ai/contracts/gateway";
export type { GatewayFlavor } from "@/lib/ai/contracts/protocol";
