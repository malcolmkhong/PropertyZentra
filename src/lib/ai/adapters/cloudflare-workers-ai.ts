/**
 * [INPUT]: depends on adapter args from runtime, shared adapter message/HTTP helpers and provider auth headers
 * [OUTPUT]: exports cloudflareWorkersAiAdapter for the native Cloudflare Workers AI REST protocol
 * [POS]: wire adapter for Workers AI /ai/run native endpoint; keeps Workers AI result shapes out of the OpenAI chat adapter
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */
import { adapterMessages, estTokens, postJson, temperatureFor, type AdapterArgs, type AdapterResult, type UpstreamCallMeta } from "./shared";
import { providerAuthHeaders } from "@/lib/ai/providers";

type WorkersAiResult = {
  response?: unknown;
  reasoning?: unknown;
  usage?: { prompt_tokens?: unknown; completion_tokens?: unknown; input_tokens?: unknown; output_tokens?: unknown };
};

type WorkersAiResponse = {
  result?: string | WorkersAiResult;
  success?: boolean;
  errors?: { message?: unknown }[];
};

function numberOrUndefined(value: unknown): number | undefined {
  return typeof value === "number" && Number.isFinite(value) ? value : undefined;
}

export async function cloudflareWorkersAiAdapter(args: AdapterArgs): Promise<AdapterResult> {
  const { cfg, system, prompt, maxTokens, temperature, messages } = args;
  if (!cfg.baseUrl) throw new Error("Base URL is not configured for this provider");

  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    ...providerAuthHeaders(cfg.preset.id, cfg.apiKey, "cloudflare-workers-ai"),
    ...(cfg.headers ?? {}),
  };
  const body: Record<string, unknown> = {
    messages: [{ role: "system", content: system }, ...adapterMessages({ messages, prompt })],
  };
  if (typeof maxTokens === "number" && maxTokens > 0) body.max_tokens = maxTokens;
  const temp = temperatureFor(cfg, temperature);
  if (temp !== undefined) body.temperature = temp;

  const url = `${cfg.baseUrl.replace(/\/+$/, "")}/${cfg.model.replace(/^\/+/, "")}`;
  const meta: UpstreamCallMeta = {};
  const data = (await postJson(url, headers, body, cfg.preset.vendor, args.signal, meta)) as WorkersAiResponse | null;
  if (data?.success === false) {
    const detail = (data.errors ?? [])
      .map((error) => (typeof error?.message === "string" ? error.message : ""))
      .filter(Boolean)
      .join("; ");
    throw new Error(`${cfg.preset.vendor} request failed: ${detail || "unknown Workers AI error"}`);
  }
  const result = data?.result;
  const textValue = typeof result === "string"
    ? result
    : typeof result?.response === "string"
      ? result.response
      : "";
  const text = textValue.trim();
  if (!text) throw new Error(`${cfg.preset.vendor} returned an empty completion`);
  const usage = typeof result === "object" && result ? result.usage : undefined;
  const promptTokens = numberOrUndefined(usage?.prompt_tokens) ?? numberOrUndefined(usage?.input_tokens);
  const completionTokens = numberOrUndefined(usage?.completion_tokens) ?? numberOrUndefined(usage?.output_tokens);
  const reasoningValue = typeof result === "object" && result ? result.reasoning : undefined;
  return {
    text,
    ...(typeof reasoningValue === "string" && reasoningValue.trim() ? { reasoning: reasoningValue.trim() } : {}),
    meta,
    usage: {
      promptTokens: promptTokens ?? estTokens(system + prompt),
      completionTokens: completionTokens ?? estTokens(text),
      estimated: promptTokens === undefined || completionTokens === undefined,
    },
  };
}
