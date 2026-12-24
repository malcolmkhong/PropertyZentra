/**
 * [INPUT]: depends on AiWireProtocol from ./protocol only
 * [OUTPUT]: exports GatewayAdapter, GatewayRoute, GatewayResolveInput and GatewaySetupProblem
 * [POS]: gateway port contract; gateway adapters own their env/auth headers and setup diagnostics
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */
import type { GatewayFlavor } from "./protocol";

export type GatewayResolveInput = {
  providerId: string;
  flavor: GatewayFlavor;
  /** default provider chat path (e.g. chat/completions, messages) */
  chatPath: string;
  /** provider-specific path through the gateway, supplied by gateway route config */
  providerPath?: string | null;
  env?: Record<string, string | undefined>;
};

export type GatewayRoute = {
  gatewayId: string;
  baseUrl: string;
  chatPath: string;
  headers: Record<string, string>;
};

/** Result of a gateway adapter's configuration check. */
export type GatewaySetupProblem = {
  missing: string[];
  message: string;
};

/**
 * A Gateway translates a provider request into its own URL/headers.
 * Adapters own their environment keys, auth headers and setup diagnostics.
 * Provider adapters never inspect gateway-specific environment variables or hostnames.
 */
export interface GatewayAdapter {
  id: string;
  label: string;
  isConfigured(env?: Record<string, string | undefined>): boolean;
  /** Human-readable setup problem; null when the adapter is configured. */
  configProblem?(env?: Record<string, string | undefined>): string | null;
  resolve(input: GatewayResolveInput): GatewayRoute | null;
}
