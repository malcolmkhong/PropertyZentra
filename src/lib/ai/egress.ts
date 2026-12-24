/**
 * [INPUT]: depends on neutral runtime contracts, provider strategies, gateway registry and gateway-route service
 * [OUTPUT]: exports EgressDecision, decideCompletionEgress, resolveDiscoveryEgress and EgressPurpose
 * [POS]: server-only AI egress policy boundary; decides explicit gateway vs direct path for completion and discovery and records the reason
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */
import type { AiRuntimeMode, GatewayFlavor } from "@/lib/ai/contracts";
import type { GatewayRoute } from "@/lib/ai/contracts/gateway";
import { isCustomProviderId, providerStrategy } from "@/lib/ai/providers";
import { activeGatewayId, resolveGatewayRoute } from "@/lib/ai/gateway";
import { getGatewayProviderPath } from "@/lib/services/ai-gateway-routes";

export type EgressPurpose = "completion" | "discovery";
export type EgressMode = "gateway" | "direct";
export type EgressRouteCategory = "gateway" | "native_direct" | "direct";

export type EgressDecision = {
  purpose: EgressPurpose;
  mode: EgressMode;
  gatewayId?: string;
  routeCategory: EgressRouteCategory;
  reason: string;
};

function nativeDirectReason(providerId: string): string | null {
  return providerStrategy(providerId).nativeDirect?.reason ?? null;
}

/** Completion and connection-test egress: active gateway unless explicitly native-direct or non-production dev-direct. */
export function decideCompletionEgress(input: {
  providerId: string;
  runtimeMode: AiRuntimeMode;
  gatewayId?: string | null;
}): EgressDecision {
  const nativeReason = nativeDirectReason(input.providerId);
  if (nativeReason) {
    return { purpose: "completion", mode: "direct", routeCategory: "native_direct", reason: nativeReason };
  }
  if (input.runtimeMode === "gateway") {
    return {
      purpose: "completion",
      mode: "gateway",
      gatewayId: input.gatewayId ?? activeGatewayId(),
      routeCategory: "gateway",
      reason: "Active AI Gateway runtime policy routes completion calls through the configured gateway.",
    };
  }
  return {
    purpose: "completion",
    mode: "direct",
    routeCategory: "direct",
    reason: "Non-production dev-direct runtime policy bypasses the gateway for local testing.",
  };
}

/** Discovery egress: gateway when the provider has a mapped route and the provider supports listing; otherwise documented direct path. */
export async function resolveDiscoveryEgress(input: {
  providerId: string;
  flavor: GatewayFlavor;
  runtimeMode: AiRuntimeMode;
  discovery: "api" | "static" | "none";
  modelsPath: string | null;
  gatewayId?: string | null;
}): Promise<{ decision: EgressDecision; route: GatewayRoute | null }> {
  const direct = (reason: string, routeCategory: EgressRouteCategory = "direct"): { decision: EgressDecision; route: null } => ({
    decision: { purpose: "discovery", mode: "direct", routeCategory, reason },
    route: null,
  });
  const nativeReason = nativeDirectReason(input.providerId);
  if (nativeReason) return direct(nativeReason, "native_direct");
  if (input.runtimeMode !== "gateway") return direct("Non-production dev-direct runtime policy bypasses the gateway for discovery.");
  if (input.discovery !== "api" || !input.modelsPath) {
    return direct("Provider exposes no model listing API; manual model entry or static preset metadata is the documented path.");
  }
  const strategy = providerStrategy(input.providerId);
  if (!strategy.discoveryViaGateway && !isCustomProviderId(input.providerId)) {
    return direct("Provider listing API has no gateway protocol mapping; documented direct discovery is used.");
  }
  const gatewayId = input.gatewayId ?? activeGatewayId();
  const providerPath = await getGatewayProviderPath(gatewayId, input.providerId);
  if (!providerPath) {
    return direct("Provider has no gateway route mapping for model listing; documented direct discovery is used.");
  }
  const route = resolveGatewayRoute({
    providerId: input.providerId,
    flavor: input.flavor,
    chatPath: input.modelsPath,
    providerPath,
    gatewayId,
  });
  if (!route) {
    return direct("Active gateway adapter is unavailable for model listing; documented direct discovery is used.");
  }
  return {
    decision: {
      purpose: "discovery",
      mode: "gateway",
      gatewayId,
      routeCategory: "gateway",
      reason: "Provider route mapping routes model discovery through the active gateway.",
    },
    route,
  };
}
