/**
 * [INPUT]: depends on the Cloudflare gateway adapter and gateway registry
 * [OUTPUT]: registers built-in gateway adapters at module initialization
 * [POS]: gateway composition root; keeps registry.ts free of concrete adapter imports
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */
import { cloudflareGateway } from "./cloudflare";
import { registerGateway } from "./registry";

registerGateway(cloudflareGateway);
