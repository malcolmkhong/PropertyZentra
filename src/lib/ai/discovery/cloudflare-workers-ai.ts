/**
 * [INPUT]: depends on Cloudflare AI API config from server env
 * [OUTPUT]: exports discoverCloudflareModels() and normalizeCloudflareModel()
 * [POS]: model discovery adapter under src/lib/ai/discovery; writes no DB rows
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */

export type DiscoveredModel = {
  providerKey: string;
  modelId: string;
  displayName: string;
  description: string | null;
  family: string | null;
  capabilitiesJson: string;
  contextWindow: number | null;
  maxOutputTokens: number | null;
  inputPricePerM: number | null;
  outputPricePerM: number | null;
  currency: string;
  pricingSource: string;
  pricingUpdatedAt: string | null;
  isAvailable: boolean;
  discoverySource: string;
};

export type CloudflareModel = {
  id?: unknown;
  name?: unknown;
  description?: unknown;
  context_window?: unknown;
  max_output_tokens?: unknown;
};

export function normalizeCloudflareModel(raw: CloudflareModel): DiscoveredModel | null {
  const id = typeof raw.id === "string" ? raw.id : "";
  if (!id) return null;
  const displayName = typeof raw.name === "string" && raw.name.trim() ? raw.name : id;
  const textMatch = /chat|instruct|text|llama|qwen|mistral|gemma|phi/i.test(`${id} ${displayName}`);
  return {
    providerKey: "cloudflare-workers-ai",
    modelId: id,
    displayName,
    description: typeof raw.description === "string" ? raw.description : null,
    family: id.split("/").pop()?.split("-")[0] ?? null,
    capabilitiesJson: JSON.stringify({ text: true, tools: textMatch, vision: false, reasoning: /reason|r1|think/i.test(id) }),
    contextWindow: typeof raw.context_window === "number" ? raw.context_window : null,
    maxOutputTokens: typeof raw.max_output_tokens === "number" ? raw.max_output_tokens : null,
    inputPricePerM: null,
    outputPricePerM: null,
    currency: "USD",
    pricingSource: "unavailable",
    pricingUpdatedAt: null,
    isAvailable: true,
    discoverySource: "cf_api",
  };
}

/** Real API call. Fails closed when credentials are absent; admin UI shows the error. */
export async function discoverCloudflareModels(env = process.env): Promise<DiscoveredModel[]> {
  const accountId = (env.CLOUDFLARE_ACCOUNT_ID ?? "").trim();
  const token = (env.CLOUDFLARE_API_TOKEN ?? "").trim();
  if (!accountId || !token) throw new Error("Cloudflare API credentials are not configured");
  const response = await fetch(`https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(accountId)}/ai/models/search`, {
    headers: { Authorization: `Bearer ${token}` },
    signal: AbortSignal.timeout(10_000),
  });
  if (!response.ok) throw new Error(`Cloudflare model discovery failed (${response.status})`);
  const json = (await response.json()) as { result?: CloudflareModel[] };
  return (json.result ?? []).map(normalizeCloudflareModel).filter((model): model is DiscoveredModel => Boolean(model));
}
