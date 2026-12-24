/**
 * [INPUT]: depends on gateway adapter contracts only; built-in adapters register through builtins.ts
 * [OUTPUT]: exports gateway registry, active gateway selection, route resolution, readiness diagnostics and registration
 * [POS]: gateway selection and registration point; concrete adapters are composed in builtins.ts
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */
import type { GatewayAdapter, GatewayRoute, GatewayResolveInput } from "./types";

const GATEWAY_ADAPTERS = new Map<string, GatewayAdapter>();

export const DEFAULT_GATEWAY_ID = "cloudflare";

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

/** Adapter-provided setup diagnostic; null when the active gateway is configured. */
export function gatewaySetupProblem(input: { gatewayId?: string | null; env?: Record<string, string | undefined> } = {}): string | null {
  const env = input.env ?? process.env;
  const id = input.gatewayId ?? activeGatewayId(env);
  const adapter = getGatewayAdapter(id);
  if (!adapter) return `AI Gateway "${id}" is not available.`;
  if (adapter.configProblem) return adapter.configProblem(env);
  return adapter.isConfigured(env) ? null : `${adapter.label} is not configured.`;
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
