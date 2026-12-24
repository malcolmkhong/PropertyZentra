/**
 * [INPUT]: depends on the server PostHog client (src/lib/posthog-server.ts) and the AI_PRODUCT_ANALYSIS consent
 * [OUTPUT]: exports newAiTraceId, captureAiGeneration, captureAiSpan (PostHog AI Observability manual capture)
 * [POS]: the only place that builds $ai_generation / $ai_span events; called from runtime.ts (every provider call) and chat-engine.ts (tool steps)
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 *
 * The provider adapters call the OpenAI / Anthropic / Cloudflare APIs over plain fetch (no vendor SDK), so
 * there is no wrapper client to swap and these events are captured by hand. Capturing never throws and
 * never waits on PostHog: an AI call that succeeded must not fail or stall because analytics are down.
 * Per-user events follow the same AI_PRODUCT_ANALYSIS consent as the usage ledger (runtime.ts logUsage).
 * Prompt and completion content is captured (privacy mode off): to stop that, see PRIVACY_MODE below.
 */
import { randomUUID } from "node:crypto";

/**
 * PRIVACY MODE. Set to true to leave `$ai_input`, `$ai_output_choices` and the span input/output out of
 * every event (model, provider, tokens, cost and latency are still sent).
 * https://posthog.com/docs/ai-observability/privacy-mode
 */
const PRIVACY_MODE = false;

type AiMessage = { role: string; content: string };

/** One id per chat turn (every completion and tool step of the turn shares it) or per standalone call. */
export function newAiTraceId(): string {
  return randomUUID();
}

/** `$ai_session_id` accepts letters, numbers and - _ ~ . @ ( ) ! ' : | only. */
function sessionIdOf(chatSessionId: string | undefined): string | null {
  if (!chatSessionId) return null;
  const cleaned = chatSessionId.replace(/[^A-Za-z0-9\-_~.@()!':|]/g, "_");
  return cleaned || null;
}

/** The person: the signed-in user's id (same Better Auth id the browser identifies with); none → an anonymous event. */
async function resolveIdentity(userId: string | undefined, traceId: string): Promise<{ distinctId: string; anonymous: boolean } | null> {
  if (!userId) return { distinctId: traceId, anonymous: true };
  const { hasActiveConsent } = await import("@/features/consent");
  if (!(await hasActiveConsent(userId, "AI_PRODUCT_ANALYSIS"))) return null;
  return { distinctId: userId, anonymous: false };
}

type CaptureBase = {
  traceId: string;
  userId?: string;
  chatSessionId?: string;
};

export type AiGenerationCapture = CaptureBase & {
  /** the operation label of the call (e.g. "chat:dock", "agent:news_research") */
  operation: string;
  provider: string;
  model: string;
  system: string;
  messages: AiMessage[];
  output?: string;
  inputTokens?: number | null;
  outputTokens?: number | null;
  cachedTokens?: number;
  costUsd?: number | null;
  latencyMs: number;
  temperature?: number;
  maxTokens?: number;
  error?: string;
  httpStatus?: number | null;
};

/** One `$ai_generation` per provider call (success or failure). Fire and forget. */
export async function captureAiGeneration(event: AiGenerationCapture): Promise<void> {
  try {
    const { getPostHogClient } = await import("@/lib/posthog-server");
    const client = getPostHogClient();
    if (!client) return;
    const identity = await resolveIdentity(event.userId, event.traceId);
    if (!identity) return;
    client.captureAi({
      distinctId: identity.distinctId,
      event: "$ai_generation",
      properties: {
        $ai_trace_id: event.traceId,
        $ai_session_id: sessionIdOf(event.chatSessionId),
        $ai_span_name: event.operation,
        $ai_model: event.model,
        $ai_provider: event.provider,
        ...(PRIVACY_MODE
          ? {}
          : {
              $ai_input: [{ role: "system", content: event.system }, ...event.messages],
              ...(event.output !== undefined ? { $ai_output_choices: [{ role: "assistant", content: event.output }] } : {}),
            }),
        ...(event.inputTokens != null ? { $ai_input_tokens: event.inputTokens } : {}),
        ...(event.outputTokens != null ? { $ai_output_tokens: event.outputTokens } : {}),
        ...(event.cachedTokens ? { $ai_cache_read_input_tokens: event.cachedTokens } : {}),
        ...(event.costUsd != null ? { $ai_total_cost_usd: event.costUsd } : {}),
        $ai_latency: event.latencyMs / 1000,
        ...(event.temperature !== undefined ? { $ai_temperature: event.temperature } : {}),
        ...(event.maxTokens !== undefined ? { $ai_max_tokens: event.maxTokens } : {}),
        ...(event.httpStatus != null ? { $ai_http_status: event.httpStatus } : {}),
        ...(event.error ? { $ai_is_error: true, $ai_error: event.error } : {}),
        ...(identity.anonymous ? { $process_person_profile: false } : {}),
      },
    });
  } catch {
    // analytics must never affect the AI call
  }
}

export type AiSpanCapture = CaptureBase & {
  /** the tool's name */
  tool: string;
  input?: unknown;
  output?: unknown;
  latencyMs: number;
  error?: string;
};

/** One `$ai_span` per chat tool step, sharing the turn's trace id. Fire and forget. */
export async function captureAiSpan(event: AiSpanCapture): Promise<void> {
  try {
    const { getPostHogClient } = await import("@/lib/posthog-server");
    const client = getPostHogClient();
    if (!client) return;
    const identity = await resolveIdentity(event.userId, event.traceId);
    if (!identity) return;
    client.captureAi({
      distinctId: identity.distinctId,
      event: "$ai_span",
      properties: {
        $ai_trace_id: event.traceId,
        $ai_session_id: sessionIdOf(event.chatSessionId),
        $ai_span_id: randomUUID(),
        $ai_span_name: event.tool,
        $ai_parent_id: event.traceId,
        ...(PRIVACY_MODE
          ? {}
          : {
              ...(event.input !== undefined ? { $ai_input_state: event.input } : {}),
              ...(event.output !== undefined ? { $ai_output_state: event.output } : {}),
            }),
        $ai_latency: event.latencyMs / 1000,
        ...(event.error ? { $ai_is_error: true, $ai_error: event.error } : {}),
        ...(identity.anonymous ? { $process_person_profile: false } : {}),
      },
    });
  } catch {
    // analytics must never affect the tool step
  }
}
