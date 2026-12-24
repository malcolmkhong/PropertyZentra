/**
 * [INPUT]: depends on adapter args from runtime (effective baseUrl/chatPath/headers), shared adapterMessages normalization and HTTP helpers
 * [OUTPUT]: exports openaiAdapter for OpenAI-compatible wire protocol
 * [POS]: wire adapter layer; sends the trusted system message plus the shared normalized conversation, gateway-agnostic and reading only cfg baseUrl/chatPath/headers
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */
import { adapterMessages, estTokens, isOpenAiReasoningModel, joinReasoning, postJson, splitThinkBlocks, temperatureFor, type AdapterArgs, type AdapterResult, type UpstreamCallMeta } from "./shared";
import { streamChatCompletion, type ChatCompletionUsage } from "./openai-stream";
import { providerAuthHeaders, providerStrategy } from "@/lib/ai/providers";

type ChatCompletionJson = {
  // reasoning_content: DeepSeek / Qwen / most compatible gateways; reasoning: OpenRouter
  choices?: { message?: { content?: string | null; reasoning_content?: unknown; reasoning?: unknown } }[];
  usage?: ChatCompletionUsage;
};

export async function openaiAdapter(args: AdapterArgs): Promise<AdapterResult> {
  const { cfg, system, maxTokens, temperature, network, messages, prompt } = args;
  if (!cfg.baseUrl) throw new Error("Base URL is not configured for this provider");

  const strategy = providerStrategy(cfg.preset.id);
  const model = network && strategy.networkModel ? strategy.networkModel(cfg.model) : cfg.model;
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    ...providerAuthHeaders(cfg.preset.id, cfg.apiKey, "openai"),
    ...(strategy.requestHeaders ?? {}),
    ...(cfg.headers ?? {}),
  };

  const body: Record<string, unknown> = {
    model,
    // the system prompt (persona, tool catalog, role rules) must lead the conversation too;
    // adapterMessages() gives every wire protocol the same user/assistant history and data blocks
    messages: [{ role: "system", content: system }, ...adapterMessages({ messages, prompt })],
  };
  if (typeof maxTokens === "number" && maxTokens > 0) {
    // OpenAI reasoning models only take max_completion_tokens
    body[isOpenAiReasoningModel(cfg.model) ? "max_completion_tokens" : "max_tokens"] = maxTokens;
  }
  const temp = temperatureFor(cfg, temperature);
  if (temp !== undefined) body.temperature = temp;

  const url = `${cfg.baseUrl}/${(cfg.chatPath ?? cfg.preset.chatPath).replace(/^\/+/, "")}`;
  const meta: UpstreamCallMeta = {};
  // the reasoning is wanted live: stream the reply (null = the provider does not stream → the normal call)
  const streamed = args.onReasoningDelta
    ? await streamChatCompletion({ url, headers, body, vendor: cfg.preset.vendor, stop: args.signal, onReasoningDelta: args.onReasoningDelta, metaOut: meta })
    : null;
  if (streamed && "content" in streamed) return completionResult(args, streamed.content, [streamed.reasoningContent, streamed.reasoning], streamed.usage, meta);
  const data = (streamed ? streamed.json : await postJson(url, headers, body, cfg.preset.vendor, args.signal, meta)) as ChatCompletionJson | null;
  const reply = data?.choices?.[0]?.message;
  return completionResult(args, reply?.content ?? "", [reply?.reasoning_content, reply?.reasoning], data?.usage, meta);
}

/** The answer (think blocks moved to the reasoning), the provider's reasoning and the token usage (estimated when not reported). */
function completionResult({ cfg, system, prompt }: AdapterArgs, content: string, reasoningParts: unknown[], usage: ChatCompletionUsage | undefined, meta: UpstreamCallMeta): AdapterResult {
  const { text, reasoning: inlineReasoning } = splitThinkBlocks(content);
  if (!text) throw new Error(`${cfg.preset.vendor} returned an empty completion`);
  return {
    text,
    reasoning: joinReasoning([...reasoningParts, inlineReasoning]),
    meta,
    usage: {
      promptTokens: usage?.prompt_tokens ?? estTokens(system + prompt),
      completionTokens: usage?.completion_tokens ?? estTokens(text),
      estimated: !usage,
      ...(typeof usage?.prompt_tokens_details?.cached_tokens === "number" ? { cachedTokens: usage.prompt_tokens_details.cached_tokens } : {}),
    },
  };
}
