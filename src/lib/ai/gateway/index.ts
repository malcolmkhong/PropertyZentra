/**
 * [INPUT]: depends on built-in gateway composition, gateway contract, Cloudflare adapter and gateway registry
 * [OUTPUT]: exports gateway types, Cloudflare helpers, registry, setup diagnostics and route resolution
 * [POS]: public entry point for the independent AI Gateway layer; initializes built-in adapters before runtime imports resolve
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */
import "./builtins";
export * from "./types";
export { cloudflareGateway } from "./cloudflare";
export {
  activeGatewayId,
  gatewaySetupProblem,
  isGatewayConfigured,
  registerGateway,
  resolveGatewayAdapter,
  resolveGatewayRoute,
} from "./registry";
