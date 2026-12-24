/**
 * [INPUT]: depends on the GatewayAdapter contract and protocol types in src/lib/ai/contracts
 * [OUTPUT]: exports cloudflareGateway, the Cloudflare AI Gateway adapter
 * [POS]: gateway implementation for Cloudflare; owns all Cloudflare env, URL/path/header and setup rules
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */
import type { GatewayAdapter, GatewayResolveInput } from "@/lib/ai/contracts/gateway";
import type { GatewayFlavor } from "@/lib/ai/contracts/protocol";

function gatewayRoot(env: Record<string, string | undefined> = process.env): string | null {
  const raw = (env.CLOUDFLARE_AI_GATEWAY_BASE_URL ?? "").trim();
  if (!raw) return null;
  return raw.replace(/\/+$/, "").replace(/\/(openai|anthropic)$/i, "");
}

function cleanPath(path: string): string {
  return path.replace(/^\/+/, "").trim();
}

function cloudflareHeaders(env: Record<string, string | undefined> = process.env): Record<string, string> {
  const token = (env.CLOUDFLARE_AI_GATEWAY_TOKEN ?? "").trim();
  if (!token) return {};
  return { "cf-aig-authorization": `Bearer ${token}` };
}

function cloudflareConfigProblem(env: Record<string, string | undefined> = process.env): string | null {
  const root = gatewayRoot(env);
  if (!root) return "Cloudflare AI Gateway is not configured. Set CLOUDFLARE_AI_GATEWAY_BASE_URL on the server.";
  const token = (env.CLOUDFLARE_AI_GATEWAY_TOKEN ?? "").trim();
  const allowUnauthenticated = (env.CLOUDFLARE_AI_GATEWAY_ALLOW_UNAUTHENTICATED ?? "").trim().toLowerCase() === "true";
  if (!token && !allowUnauthenticated) {
    return "Cloudflare AI Gateway is not configured. Set CLOUDFLARE_AI_GATEWAY_TOKEN on the server (or CLOUDFLARE_AI_GATEWAY_ALLOW_UNAUTHENTICATED=true for an unauthenticated gateway).";
  }
  return null;
}

export const cloudflareGateway: GatewayAdapter = {
  id: "cloudflare",
  label: "Cloudflare AI Gateway",

  isConfigured(env = process.env): boolean {
    return cloudflareConfigProblem(env) === null;
  },

  configProblem(env = process.env): string | null {
    return cloudflareConfigProblem(env);
  },

  resolve(input: GatewayResolveInput) {
    const env = input.env ?? process.env;
    const root = gatewayRoot(env);
    if (!root) return null;
    const headers = cloudflareHeaders(env);
    const chatPath = cleanPath(input.chatPath);
    const providerPath = cleanPath(input.providerPath ?? "").replace(/\/+$/, "");
    if (providerPath) {
      // providerPath is a provider prefix under the gateway root; append
      // the protocol chat path unless the prefix already contains it.
      const fullPath = chatPath && providerPath !== chatPath && !providerPath.endsWith(`/${chatPath}`)
        ? `${providerPath}/${chatPath}`
        : providerPath;
      return { gatewayId: "cloudflare", baseUrl: root, chatPath: fullPath, headers };
    }
    const prefix: GatewayFlavor = input.flavor === "anthropic" ? "anthropic" : "openai";
    // Presets such as Google already carry the provider prefix in chatPath
    // (openai/chat/completions); do not double it on the Gateway URL.
    if (chatPath === prefix || chatPath.startsWith(`${prefix}/`)) {
      return { gatewayId: "cloudflare", baseUrl: root, chatPath, headers };
    }
    return { gatewayId: "cloudflare", baseUrl: `${root}/${prefix}`, chatPath, headers };
  },
};
