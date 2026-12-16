/**
 * [INPUT]: depends on the GatewayAdapter contract and gateway helpers in ./types
 * [OUTPUT]: exports cloudflareGateway, the Cloudflare AI Gateway adapter
 * [POS]: gateway implementation for Cloudflare; owns all Cloudflare URL/path/header rules
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */
import { gatewayHeaders, type GatewayAdapter, type GatewayFlavor, type GatewayResolveInput } from "./types";

function gatewayRoot(env: Record<string, string | undefined> = process.env): string | null {
  const raw = (env.CLOUDFLARE_AI_GATEWAY_BASE_URL ?? "").trim();
  if (!raw) return null;
  return raw.replace(/\/+$/, "").replace(/\/(openai|anthropic)$/i, "");
}

function cleanPath(path: string): string {
  return path.replace(/^\/+/, "").trim();
}

export const cloudflareGateway: GatewayAdapter = {
  id: "cloudflare",
  label: "Cloudflare AI Gateway",

  isConfigured(env = process.env): boolean {
    return gatewayRoot(env) !== null;
  },

  resolve(input: GatewayResolveInput) {
    const env = input.env ?? process.env;
    const root = gatewayRoot(env);
    if (!root) return null;
    const headers = gatewayHeaders(input.flavor, env);
    const chatPath = cleanPath(input.chatPath);
    const gatewayProviderPath = cleanPath(input.gatewayProviderPath ?? "").replace(/\/+$/, "");
    if (gatewayProviderPath) {
      // gatewayProviderPath is a provider prefix under the gateway root; append
      // the protocol chat path unless the prefix already contains it.
      const fullPath = chatPath && gatewayProviderPath !== chatPath && !gatewayProviderPath.endsWith(`/${chatPath}`)
        ? `${gatewayProviderPath}/${chatPath}`
        : gatewayProviderPath;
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
