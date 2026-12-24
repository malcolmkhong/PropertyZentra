/**
 * Streamed OpenAI chat completions (server-sent events), used when the caller wants the model's
 * reasoning live: reasoning deltas (`reasoning_content` / `reasoning`, and `<think>` text inside the
 * content) are passed on as they arrive, and the whole reply is assembled for the adapter, which
 * builds the same result as for a non-streamed call.
 */
import { errorMessage } from "@/lib/core/api-client";
import { redactAiError } from "@/lib/ai/errors";
import { safeFetch } from "@/lib/ai/url-safety";
import { REQUEST_TIMEOUT_MS, captureUpstreamMeta, readApiError, rejectsParam, type UpstreamCallMeta } from "./shared";

/** `prompt_tokens_details.cached_tokens`: the part of the prompt read from the provider's prompt cache (OpenAI, MiniMax: automatic prefix caching). */
export type ChatCompletionUsage = { prompt_tokens?: number; completion_tokens?: number; prompt_tokens_details?: { cached_tokens?: number } | null };

/** What one streamed completion assembled. */
export type StreamedCompletion = {
  content: string;
  /** DeepSeek / Qwen / MiniMax / most compatible gateways */
  reasoningContent: string;
  /** OpenRouter */
  reasoning: string;
  /** only when the provider sent a usage chunk (`stream_options.include_usage`) */
  usage?: ChatCompletionUsage;
};

type StreamChunk = {
  error?: unknown;
  usage?: ChatCompletionUsage | null;
  choices?: { delta?: { content?: unknown; reasoning_content?: unknown; reasoning?: unknown } }[];
};

const THINK_OPEN = "<think>";
const THINK_CLOSE = "</think>";

/** Length of the longest end of `text` that could be the start of `tag` (held back until the next chunk). */
function partialTagLength(text: string, tag: string): number {
  const lower = text.toLowerCase();
  for (let length = Math.min(tag.length - 1, text.length); length > 0; length--) {
    if (tag.startsWith(lower.slice(-length))) return length;
  }
  return 0;
}

/**
 * Reader of a chat-completions SSE body: `push` decoded text in any pieces, then `finish` for the
 * assembled completion. Comment / event lines and malformed data lines are skipped; an `error`
 * object in the stream fails the call; nothing after `data: [DONE]` is read.
 */
export function createChatStreamParser(onReasoningDelta: (text: string) => void) {
  const completion: StreamedCompletion = { content: "", reasoningContent: "", reasoning: "" };
  let pendingLine = "";
  /** content not yet passed on: the inside of a think block, or what may be a tag cut by the chunk end */
  let pendingContent = "";
  let inThink = false;
  let done = false;
  const emit = (text: string) => {
    if (text) onReasoningDelta(text);
  };

  /** `<think>` blocks may be split anywhere across chunks; their inside is reasoning. */
  const readContent = (piece: string) => {
    let rest = pendingContent + piece;
    for (;;) {
      const tag = inThink ? THINK_CLOSE : THINK_OPEN;
      const at = rest.toLowerCase().indexOf(tag);
      if (at < 0) {
        const keep = partialTagLength(rest, tag);
        if (inThink) emit(rest.slice(0, rest.length - keep));
        pendingContent = rest.slice(rest.length - keep);
        return;
      }
      if (inThink) emit(rest.slice(0, at));
      rest = rest.slice(at + tag.length);
      inThink = !inThink;
    }
  };

  const readLine = (line: string) => {
    const text = line.trim();
    if (done || !text.startsWith("data:")) return;
    const data = text.slice("data:".length).trim();
    if (data === "[DONE]") {
      done = true;
      return;
    }
    let chunk: StreamChunk;
    try {
      chunk = JSON.parse(data) as StreamChunk;
    } catch {
      return;
    }
    if (chunk.error) throw new Error(readApiError(chunk, 200));
    if (chunk.usage) completion.usage = chunk.usage;
    const delta = chunk.choices?.[0]?.delta;
    if (!delta) return;
    const reasoningContent = typeof delta.reasoning_content === "string" ? delta.reasoning_content : "";
    const reasoning = typeof delta.reasoning === "string" ? delta.reasoning : "";
    completion.reasoningContent += reasoningContent;
    completion.reasoning += reasoning;
    // a gateway that sends both fields sends the same text twice: pass it on once
    emit(reasoningContent || reasoning);
    if (typeof delta.content === "string" && delta.content) {
      completion.content += delta.content;
      readContent(delta.content);
    }
  };

  return {
    push(text: string) {
      pendingLine += text;
      let lineEnd: number;
      while ((lineEnd = pendingLine.indexOf("\n")) >= 0) {
        const line = pendingLine.slice(0, lineEnd);
        pendingLine = pendingLine.slice(lineEnd + 1);
        readLine(line);
      }
    },
    finish(): StreamedCompletion {
      readLine(pendingLine);
      pendingLine = "";
      if (inThink) emit(pendingContent);
      pendingContent = "";
      return completion;
    },
  };
}

type StreamRequest = {
  url: string;
  headers: Record<string, string>;
  /** the non-streamed request body; `stream` and `stream_options` are added here */
  body: Record<string, unknown>;
  vendor: string;
  stop?: AbortSignal;
  onReasoningDelta: (text: string) => void;
  metaOut?: UpstreamCallMeta;
};

/**
 * POST the completion with `stream: true` and read it as it arrives. Returns the assembled
 * completion; `{ json }` when the provider ignored `stream` and answered in one piece; null when it
 * rejected streaming (the caller then makes the normal call). Like `postJson`, a rejected
 * temperature is retried once without it; Stop and the time limit abort the reading too.
 */
export async function streamChatCompletion(request: StreamRequest): Promise<StreamedCompletion | { json: unknown } | null> {
  const { url, headers, vendor, stop } = request;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  const abort = () => controller.abort();
  if (stop?.aborted) controller.abort();
  stop?.addEventListener("abort", abort, { once: true });
  const failure = (e: unknown, what: string) => (stop?.aborted ? new Error("Stopped by the user") : new Error(`${what} — ${redactAiError(errorMessage(e, "network error"))}`));
  const send = async (payload: Record<string, unknown>) => {
    const startedAt = Date.now();
    try {
      const res = await safeFetch(url, { method: "POST", headers, body: JSON.stringify(payload), signal: controller.signal });
      captureUpstreamMeta(request.metaOut, res, startedAt);
      return res;
    } catch (e) {
      throw failure(e, `Could not reach ${vendor}`);
    }
  };
  try {
    let body: Record<string, unknown> = { ...request.body, stream: true, stream_options: { include_usage: true } };
    let res = await send(body);
    let message = res.ok ? "" : readApiError(await res.json().catch(() => null), res.status);
    if (!res.ok && "temperature" in body && rejectsParam(res.status, message, "temperature")) {
      const { temperature: _dropped, ...rest } = body;
      void _dropped;
      body = rest;
      res = await send(body);
      message = res.ok ? "" : readApiError(await res.json().catch(() => null), res.status);
    }
    if (!res.ok) {
      if (rejectsParam(res.status, message, "stream")) return null;
      throw new Error(`${vendor} request failed (HTTP ${res.status}): ${redactAiError(message)}`);
    }
    if (!res.body || (res.headers.get("content-type") ?? "").includes("application/json")) return { json: await res.json().catch(() => null) };

    const parser = createChatStreamParser(request.onReasoningDelta);
    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    for (;;) {
      let part: Awaited<ReturnType<typeof reader.read>>;
      try {
        part = await reader.read();
      } catch (e) {
        throw failure(e, `${vendor} reply was cut off`);
      }
      if (controller.signal.aborted) throw failure(new Error("timed out"), `${vendor} reply was cut off`);
      if (part.done) break;
      parser.push(decoder.decode(part.value, { stream: true }));
    }
    parser.push(decoder.decode());
    return parser.finish();
  } finally {
    clearTimeout(timer);
    stop?.removeEventListener("abort", abort);
    controller.abort(); // closes a reply left half-read by an error (no effect on a finished one)
  }
}
