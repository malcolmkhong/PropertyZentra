/**
 * [INPUT]: no runtime dependencies; pure contract for AI Gateway routing
 * [OUTPUT]: exports GatewayAdapter, route input/result types, and the gateway auth-header helper
 * [POS]: gateway boundary between runtime/provider adapters and gateway implementations; never imported by frontend code
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */

export type GatewayFlavor = "openai" | "anthropic";

export type GatewayResolveInput = {
  providerId: string;
  flavor: GatewayFlavor;
  /** default provider chat path (e.g. chat/completions, messages) */
  chatPath: string;
  /** provider-specific path through the gateway (e.g. custom providers) */
  gatewayProviderPath?: string | null;
  env?: Record<string, string | undefined>;
};

export type GatewayRoute = {
  gatewayId: string;
  baseUrl: string;
  chatPath: string;
  headers: Record<string, string>;
};

/**
 * A Gateway translates a provider request into its own URL/headers.
 * Provider adapters never inspect gateway-specific environment variables or hostnames.
 */
export interface GatewayAdapter {
  id: string;
  label: string;
  isConfigured(env?: Record<string, string | undefined>): boolean;
  resolve(input: GatewayResolveInput): GatewayRoute | null;
}

/** Cloudflare gateway auth header, empty when no token is configured. */
export function gatewayHeaders(env: Record<string, string | undefined> = process.env): Record<string, string> {
  const token = (env.CLOUDFLARE_AI_GATEWAY_TOKEN ?? "").trim();
  if (!token) return {};
  return { "cf-aig-authorization": `Bearer ${token}` };
}
