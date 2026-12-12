/** Anthropic messages wire protocol. */
import { estTokens, joinReasoning, postJson, temperatureFor, type AdapterArgs, type AdapterResult } from "./shared";

export async function anthropicAdapter(args: AdapterArgs): Promise<AdapterResult> {
  const { cfg, system, prompt, maxTokens, temperature, network, messages } = args;
  if (!cfg.baseUrl) throw new Error("Base URL is not configured for this provider");

  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    "x-api-key": cfg.apiKey,
    "anthropic-version": "2023-06-01",
  };
  const gatewayToken = (process.env.CLOUDFLARE_AI_GATEWAY_TOKEN ?? "").trim();
  if (cfg.baseUrl?.includes("gateway.ai.cloudflare.com") && gatewayToken) {
    headers["cf-aig-authorization"] = `Bearer ${gatewayToken}`;
  }

  const body: Record<string, unknown> = {
    model: cfg.model,
    max_tokens: typeof maxTokens === "number" && maxTokens > 0 ? maxTokens : 2048,
    system,
    messages: messages ?? [{ role: "user", content: prompt }],
  };
  const temp = temperatureFor(cfg, temperature);
  if (temp !== undefined) body.temperature = temp;
  if (network) {
    // Anthropic server-side web search tool — the model can query the live web
    body.tools = [{ type: "web_search_20250305", name: "web_search" }];
  }

  const url = `${cfg.baseUrl}/${cfg.preset.chatPath.replace(/^\/+/, "")}`;
  const data = (await postJson(url, headers, body, cfg.preset.vendor, args.signal)) as {
    content?: { type?: string; text?: string; thinking?: string }[];
    usage?: { input_tokens?: number; output_tokens?: number };
  };
  const text = (data.content ?? [])
    .filter((c) => c?.type === "text" && typeof c.text === "string")
    .map((c) => c.text)
    .join("\n")
    .trim();
  if (!text) throw new Error(`${cfg.preset.vendor} returned an empty completion`);
  return {
    text,
    // extended-thinking blocks, when the model returns them (redacted blocks carry no readable text)
    reasoning: joinReasoning((data.content ?? []).filter((c) => c?.type === "thinking").map((c) => c.thinking)),
    usage: {
      promptTokens: data.usage?.input_tokens ?? estTokens(system + prompt),
      completionTokens: data.usage?.output_tokens ?? estTokens(text),
      estimated: !data.usage,
    },
  };
}
