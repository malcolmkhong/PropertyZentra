/**
 * [INPUT]: no runtime dependencies; pure config for Cloudflare AI Gateway routing
 * [OUTPUT]: exports gateway base URL builder and header builder
 * [POS]: edge routing layer used by AI runtime; never imported by frontend code
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */

export type GatewayFlavor = "openai" | "anthropic";

export function gatewayBaseUrl(flavor: GatewayFlavor, env: Record<string, string | undefined> = process.env): string | null {
  const raw = (env.CLOUDFLARE_AI_GATEWAY_BASE_URL ?? "").trim();
  if (!raw) return null;
  const base = raw.replace(/\/+$/, "");
  const suffix = flavor === "anthropic" ? "/anthropic" : "/openai";
  return base.endsWith(suffix) ? base : `${base}${suffix}`;
}

export function gatewayHeaders(flavor: GatewayFlavor, env: Record<string, string | undefined> = process.env): Record<string, string> {
  const token = (env.CLOUDFLARE_AI_GATEWAY_TOKEN ?? "").trim();
  if (!token) return {};
  return { "cf-aig-authorization": `Bearer ${token}` };
}
