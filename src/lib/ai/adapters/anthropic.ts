/**
 * [INPUT]: depends on adapter args from runtime (effective baseUrl/chatPath/headers), shared adapterMessages normalization and HTTP helpers
 * [OUTPUT]: exports anthropicAdapter for Anthropic messages wire protocol
 * [POS]: wire adapter layer; sends the trusted system field plus the same normalized conversation as the OpenAI-compatible adapter, reading only cfg baseUrl/chatPath/headers
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */
import { adapterMessages, estTokens, joinReasoning, postJson, temperatureFor, type AdapterArgs, type AdapterResult, type UpstreamCallMeta } from "./shared";
import { providerAuthHeaders, providerStrategy } from "@/lib/ai/providers";

export async function anthropicAdapter(args: AdapterArgs): Promise<AdapterResult> {
  const { cfg, system, prompt, maxTokens, temperature, network, messages } = args;
  if (!cfg.baseUrl) throw new Error("Base URL is not configured for this provider");

  const strategy = providerStrategy(cfg.preset.id);
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    ...providerAuthHeaders(cfg.preset.id, cfg.apiKey, "anthropic"),
    "anthropic-version": "2023-06-01",
    ...(strategy.requestHeaders ?? {}),
    ...(cfg.headers ?? {}),
  };

  const body: Record<string, unknown> = {
    model: cfg.model,
    max_tokens: typeof maxTokens === "number" && maxTokens > 0 ? maxTokens : 2048,
    system,
    // the same normalized user/assistant history the OpenAI-compatible adapter sends
    messages: adapterMessages({ messages, prompt }),
  };
  const temp = temperatureFor(cfg, temperature);
  if (temp !== undefined) body.temperature = temp;
  if (network) {
    // Anthropic server-side web search tool — the model can query the live web
    body.tools = [{ type: "web_search_20250305", name: "web_search" }];
  }

  const url = `${cfg.baseUrl}/${(cfg.chatPath ?? cfg.preset.chatPath).replace(/^\/+/, "")}`;
  const meta: UpstreamCallMeta = {};
  const data = (await postJson(url, headers, body, cfg.preset.vendor, args.signal, meta)) as {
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
    meta,
    usage: {
      promptTokens: data.usage?.input_tokens ?? estTokens(system + prompt),
      completionTokens: data.usage?.output_tokens ?? estTokens(text),
      estimated: !data.usage,
    },
  };
}
