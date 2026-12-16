/**
 * [INPUT]: depends on gateway contract, Cloudflare adapter and gateway registry
 * [OUTPUT]: exports gateway types, Cloudflare helpers, registry and route resolution
 * [POS]: public entry point for the independent AI Gateway layer
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */
export * from "./types";
export { cloudflareGateway } from "./cloudflare";
export {
  DEFAULT_GATEWAY_ID,
  activeGatewayId,
  getGatewayAdapter,
  isGatewayConfigured,
  listGateways,
  registerGateway,
  resolveGatewayAdapter,
  resolveGatewayRoute,
} from "./registry";
