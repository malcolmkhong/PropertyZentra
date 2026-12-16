/**
 * [INPUT]: depends on gateway adapters and the GatewayAdapter contract
 * [OUTPUT]: exports gateway registry, active gateway selection, route resolution and registration
 * [POS]: single gateway selection point for runtime; future gateways register here without runtime changes
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */
import { cloudflareGateway } from "./cloudflare";
import type { GatewayAdapter, GatewayRoute, GatewayResolveInput } from "./types";

const GATEWAY_ADAPTERS = new Map<string, GatewayAdapter>([["cloudflare", cloudflareGateway]]);

export const DEFAULT_GATEWAY_ID = "cloudflare";

export function listGateways(): { id: string; label: string }[] {
  return [...GATEWAY_ADAPTERS.values()].map((adapter) => ({ id: adapter.id, label: adapter.label }));
}

export function getGatewayAdapter(id: string | null | undefined): GatewayAdapter | null {
  if (!id) return null;
  return GATEWAY_ADAPTERS.get(id) ?? null;
}

/** Active gateway id: AI_GATEWAY_ID when configured, otherwise Cloudflare. */
export function activeGatewayId(env: Record<string, string | undefined> = process.env): string {
  return (env.AI_GATEWAY_ID ?? "").trim() || DEFAULT_GATEWAY_ID;
}

export function resolveGatewayAdapter(id?: string | null, env: Record<string, string | undefined> = process.env): GatewayAdapter | null {
  return getGatewayAdapter(id ?? activeGatewayId(env));
}

export function isGatewayConfigured(input: { gatewayId?: string | null; env?: Record<string, string | undefined> } = {}): boolean {
  const env = input.env ?? process.env;
  const adapter = resolveGatewayAdapter(input.gatewayId, env);
  return Boolean(adapter?.isConfigured(env));
}

export function resolveGatewayRoute(input: GatewayResolveInput & { gatewayId?: string | null }): GatewayRoute | null {
  const env = input.env ?? process.env;
  const adapter = resolveGatewayAdapter(input.gatewayId, env);
  if (!adapter) return null;
  return adapter.resolve({ ...input, env });
}

/** Register an additional gateway at startup (tests / future integrations). */
export function registerGateway(adapter: GatewayAdapter): void {
  GATEWAY_ADAPTERS.set(adapter.id, adapter);
}
