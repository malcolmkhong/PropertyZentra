/**
 * [INPUT]: depends on neutral contracts from @/lib/ai/contracts and core error helpers; no provider-specific state or runtime imports
 * [OUTPUT]: exports adapterMessages(), AdapterArgs, AdapterResult, token estimation, reasoning helpers, redacted HTTP error helpers and sampling rules
 * [POS]: shared wire-adapter plumbing; adapterMessages() gives OpenAI-compatible and Anthropic protocols the same normalized user/assistant history
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 *
 * Shared plumbing for the wire adapters: request arguments, HTTP helpers and
 * the per-provider rules for optional sampling parameters.
 */
import type { AiCompletionUsage, AiRuntimeConfig } from "@/lib/ai/contracts";
import { redactAiError } from "@/lib/ai/errors";
import { safeFetch } from "@/lib/ai/url-safety";
import { errorMessage } from "@/lib/core/api-client";

export type ChatMessageInput = { role: "user" | "assistant"; content: string };

export type AdapterArgs = {
  cfg: AiRuntimeConfig;
  system: string;
  prompt: string;
  /** full conversation (chat dock); when provided, adapters use it instead of system+prompt */
  messages?: ChatMessageInput[];
  maxTokens?: number;
  temperature?: number;
  network: boolean;
  /** aborts the request (the user stopped the chat turn) */
  signal?: AbortSignal;
  /** receives the model's reasoning as it is generated (the adapter streams the reply when it can) */
  onReasoningDelta?: (text: string) => void;
};

export type AdapterResult = {
  text: string;
  usage: AiCompletionUsage;
  /** the model's own reasoning when the provider returns it — kept apart from the answer text */
  reasoning?: string;
  /** safe upstream observability fields for the usage ledger */
  meta?: UpstreamCallMeta;
};

export type UpstreamCallMeta = {
  upstreamRequestId?: string;
  upstreamStatus?: number;
  upstreamLatencyMs?: number;
};

const REQUEST_ID_HEADERS = ["cf-ray", "x-request-id", "request-id", "x-amzn-requestid", "x-ds-trace-id"];

/** Safe upstream request id header, when the provider/gateway returns one. */
export function upstreamRequestId(res: Response): string | undefined {
  for (const name of REQUEST_ID_HEADERS) {
    const value = res.headers.get(name)?.trim();
    if (value) return value.slice(0, 120);
  }
  return undefined;
}

export function captureUpstreamMeta(meta: UpstreamCallMeta | undefined, res: Response, startedAt: number): void {
  if (!meta) return;
  meta.upstreamStatus = res.status;
  meta.upstreamLatencyMs = Date.now() - startedAt;
  const id = upstreamRequestId(res);
  if (id) meta.upstreamRequestId = id;
}

export const estTokens = (text: string): number => Math.ceil((text ?? "").length / 4);

/**
 * Wire conversation shared by every adapter. The trusted system instruction travels in its own
 * field; every user/assistant message (including fenced untrusted-data blocks) stays byte-identical
 * across protocols. Consecutive same-role messages merge and the list always starts with a user
 * turn, matching both OpenAI chat-completions and Anthropic messages requirements.
 */
export function adapterMessages(args: Pick<AdapterArgs, "messages" | "prompt">): ChatMessageInput[] {
  const source = args.messages && args.messages.length > 0 ? args.messages : [{ role: "user" as const, content: args.prompt }];
  const merged: ChatMessageInput[] = [];
  for (const message of source) {
    if (message.role !== "user" && message.role !== "assistant") continue;
    const content = typeof message.content === "string" ? message.content : "";
    const last = merged[merged.length - 1];
    if (last && last.role === message.role) last.content = `${last.content}\n\n${content}`;
    else merged.push({ role: message.role, content });
  }
  while (merged.length > 0 && merged[0].role !== "user") merged.shift();
  return merged.length > 0 ? merged : [{ role: "user", content: args.prompt }];
}

/** Non-empty reasoning parts joined into one text (duplicates dropped), or undefined when there is none. */
export function joinReasoning(parts: unknown[]): string | undefined {
  const texts = parts.filter((part): part is string => typeof part === "string").map((part) => part.trim()).filter(Boolean);
  const joined = Array.from(new Set(texts)).join("\n\n");
  return joined || undefined;
}

/**
 * Separate `<think>…</think>` blocks that some models (DeepSeek R1, Qwen, MiniMax…) write into
 * the answer itself. A reply may also start mid-thought with only the closing tag, or be cut off
 * inside an unclosed block. Text without think tags is returned unchanged.
 */
export function splitThinkBlocks(content: string): { text: string; reasoning?: string } {
  if (!/<\/?think>/i.test(content)) return { text: content };
  const thoughts: string[] = [];
  let text = content.replace(/<think>([\s\S]*?)<\/think>/gi, (_block, inner: string) => {
    thoughts.push(inner);
    return "";
  });
  const orphanClose = text.search(/<\/think>/i);
  if (orphanClose >= 0) {
    thoughts.unshift(text.slice(0, orphanClose));
    text = text.slice(orphanClose + "</think>".length);
  }
  const unclosedOpen = text.search(/<think>/i);
  if (unclosedOpen >= 0) {
    thoughts.push(text.slice(unclosedOpen + "<think>".length));
    text = text.slice(0, unclosedOpen);
  }
  return { text: text.trim(), reasoning: joinReasoning(thoughts) };
}

/** Longest wait for one provider request (a streamed reply must be complete within it too). */
export const REQUEST_TIMEOUT_MS = 120_000;

/** fetch with a time limit; `stop` (the caller's signal) aborts it too. */
export async function fetchWithTimeout(url: string, init: RequestInit, timeoutMs = REQUEST_TIMEOUT_MS, stop?: AbortSignal): Promise<Response> {
  const controller = new AbortController();
  const abortTimer = setTimeout(() => controller.abort(), timeoutMs);
  const abort = () => controller.abort();
  if (stop?.aborted) controller.abort();
  stop?.addEventListener("abort", abort, { once: true });
  try {
    return await safeFetch(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(abortTimer);
    stop?.removeEventListener("abort", abort);
  }
}

export function readApiError(body: unknown, status: number): string {
  if (body && typeof body === "object") {
    const errorBody = body as { error?: unknown; message?: unknown };
    if (typeof errorBody.error === "string") return errorBody.error;
    if (typeof errorBody.message === "string") return errorBody.message;
    if (errorBody.error && typeof errorBody.error === "object") {
      const errorField = errorBody.error as { message?: unknown };
      if (typeof errorField.message === "string") return errorField.message;
    }
  }
  return `Provider returned HTTP ${status}`;
}

/**
 * OpenAI reasoning models (o-series, GPT-5 family) accept no custom
 * temperature and take max_completion_tokens instead of max_tokens. Matches
 * the bare id and OpenRouter's "openai/..." form.
 */
export function isOpenAiReasoningModel(model: string): boolean {
  return /^(openai\/)?(o\d|gpt-5)/i.test(model.trim());
}

/**
 * Temperature to send for this provider and model: clamped into the preset's
 * accepted range, or undefined when the model does not accept one.
 */
export function temperatureFor(cfg: AiRuntimeConfig, requested: number | undefined): number | undefined {
  if (typeof requested !== "number" || !Number.isFinite(requested)) return undefined;
  if (isOpenAiReasoningModel(cfg.model)) return undefined;
  const range = cfg.preset.temperature;
  if (!range) return requested;
  return Math.min(range.max, Math.max(range.min, requested));
}

/** A 400 that names an optional parameter — worth one retry without it. */
export function rejectsParam(status: number, message: string, param: string): boolean {
  return status === 400 && message.toLowerCase().includes(param.toLowerCase());
}

/**
 * POST JSON and parse the reply. When the provider rejects the temperature
 * (some models only accept their default), retry once without it.
 * Completion calls are non-idempotent (billed provider tokens), so no other
 * automatic completion retry is allowed; preserve user cancellation.
 */
export async function postJson(
  url: string,
  headers: Record<string, string>,
  body: Record<string, unknown>,
  vendor: string,
  stop?: AbortSignal,
  meta?: UpstreamCallMeta,
): Promise<unknown> {
  const send = async (payload: Record<string, unknown>) => {
    const startedAt = Date.now();
    let res: Response;
    try {
      res = await fetchWithTimeout(url, { method: "POST", headers, body: JSON.stringify(payload) }, undefined, stop);
    } catch (e) {
      if (stop?.aborted) throw new Error("Stopped by the user");
      const msg = redactAiError(errorMessage(e, "network error"));
      throw new Error(`Could not reach ${vendor} — ${msg}`);
    }
    captureUpstreamMeta(meta, res, startedAt);
    const json: unknown = await res.json().catch(() => null);
    return { res, json };
  };
  let { res, json } = await send(body);
  if (!res.ok && "temperature" in body && rejectsParam(res.status, readApiError(json, res.status), "temperature")) {
    const { temperature: _dropped, ...rest } = body;
    void _dropped;
    ({ res, json } = await send(rest));
  }
  if (!res.ok) {
    throw new Error(`${vendor} request failed (HTTP ${res.status}): ${redactAiError(readApiError(json, res.status))}`);
  }
  return json;
}
