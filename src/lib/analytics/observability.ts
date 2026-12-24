/**
 * [INPUT]: depends on posthog-node, hasActiveConsent, AI consent policy and redaction/event allowlist helpers
 * [OUTPUT]: exports newAiTraceId, captureAiGeneration, captureAiSpan and captureServerConversion
 * [POS]: server analytics boundary for metadata-only AI Observability and consent-gated conversion events; never throws and never waits on PostHog
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */
import { randomUUID } from "node:crypto";
import { PostHog } from "posthog-node";
import { hasActiveConsent } from "@/features/consent";
import { canCaptureAiContent, canCaptureAiMetadata } from "./policy";
import { redactSecrets, sanitizeContent } from "./redact";
import { sanitizeEventProperties, type ClientEventName } from "./events";

type AiCaptureIdentity = {
  traceId: string;
  userId?: string;
  chatSessionId?: string;
  assistant?: string;
  accountRole?: string;
};

type AiGenerationInput = AiCaptureIdentity & {
  operation: string;
  provider: string;
  model: string;
  system?: string;
  prompt?: string;
  messages?: { role: string; content: string }[];
  output?: string;
  inputTokens?: number | null;
  outputTokens?: number | null;
  cachedTokens?: number;
  costUsd?: number | null;
  latencyMs: number;
  temperature?: number;
  maxTokens?: number;
  errorCategory?: string;
  httpStatus?: number | null;
};

type AiSpanInput = AiCaptureIdentity & {
  tool: string;
  input?: unknown;
  output?: unknown;
  latencyMs: number;
  error?: string;
};

let client: PostHog | null = null;

/** One id per chat turn; every completion and tool span of the turn shares it. */
export function newAiTraceId(): string {
  return randomUUID();
}

function projectToken(): string {
  return (process.env.NEXT_PUBLIC_POSTHOG_PROJECT_TOKEN ?? "").trim();
}

function projectHost(): string {
  return (process.env.NEXT_PUBLIC_POSTHOG_HOST ?? "").trim() || "https://us.i.posthog.com";
}

function getClient(): PostHog | null {
  const token = projectToken();
  if (!token) return null;
  if (!client) {
    client = new PostHog(token, {
      host: projectHost(),
      flushAt: 1,
      flushInterval: 0,
      requestTimeout: 2000,
      fetchRetryCount: 0,
      enableExceptionAutocapture: false,
      disableGeoip: true,
      privacyMode: true,
    });
  }
  return client;
}

function cleanSessionId(value: string | undefined): string | undefined {
  if (!value) return undefined;
  const cleaned = value.replace(/[^A-Za-z0-9\-_~.@()!':|]/g, "_");
  return cleaned || undefined;
}

async function resolveCaptureConsent(userId: string | undefined, accountRole: string | undefined) {
  if (!userId) return null;
  try {
    const aiProductAnalysis = await hasActiveConsent(userId, "AI_PRODUCT_ANALYSIS");
    const metadata = canCaptureAiMetadata({ userId, aiProductAnalysis });
    if (!metadata) return null;
    const aiContentDiagnostics = String(accountRole ?? "").toUpperCase() === "ADMIN"
      ? false
      : await hasActiveConsent(userId, "AI_CONTENT_DIAGNOSTICS");
    return {
      metadata,
      content: canCaptureAiContent({ userId, aiProductAnalysis, aiContentDiagnostics, accountRole }),
    };
  } catch {
    return null;
  }
}

function captureAiEvent(distinctId: string, event: "$ai_generation" | "$ai_span", properties: Record<string, unknown>): void {
  try {
    const ph = getClient();
    if (!ph) return;
    ph.captureAi({ distinctId, event, properties });
  } catch {
    // Observability must never affect the AI call.
  }
}

/** One `$ai_generation` per provider call. Content is included only with explicit AI content consent and never for admins. */
export async function captureAiGeneration(input: AiGenerationInput): Promise<void> {
  if (!projectToken() || !input.userId) return;
  const consent = await resolveCaptureConsent(input.userId, input.accountRole);
  if (!consent?.metadata || !input.userId) return;
  const properties: Record<string, unknown> = {
    $ai_trace_id: input.traceId,
    $ai_span_name: input.operation,
    $ai_provider: input.provider,
    $ai_model: input.model,
    $ai_latency: input.latencyMs / 1000,
    ...(cleanSessionId(input.chatSessionId) ? { $ai_session_id: cleanSessionId(input.chatSessionId) } : {}),
    ...(input.inputTokens != null ? { $ai_input_tokens: input.inputTokens } : {}),
    ...(input.outputTokens != null ? { $ai_output_tokens: input.outputTokens } : {}),
    ...(input.cachedTokens ? { $ai_cache_read_input_tokens: input.cachedTokens } : {}),
    ...(input.costUsd != null ? { $ai_total_cost_usd: input.costUsd } : {}),
    ...(input.temperature !== undefined ? { $ai_temperature: input.temperature } : {}),
    ...(input.maxTokens !== undefined ? { $ai_max_tokens: input.maxTokens } : {}),
    ...(input.httpStatus != null ? { $ai_http_status: input.httpStatus } : {}),
    ...(input.errorCategory
      ? { $ai_is_error: true, $ai_error: redactSecrets(input.errorCategory).slice(0, 80) }
      : {}),
  };
  if (consent.content) {
    const history = input.messages?.length
      ? input.messages.map((message) => ({ role: message.role, content: message.content }))
      : [{ role: "user", content: input.prompt ?? "" }];
    const system = input.system?.trim() ? [{ role: "system", content: input.system }] : [];
    properties.$ai_input = sanitizeContent([...system, ...history]);
    if (input.output !== undefined) {
      properties.$ai_output_choices = sanitizeContent([{ role: "assistant", content: input.output }]);
    }
  }
  captureAiEvent(input.userId, "$ai_generation", properties);
}

/** One `$ai_span` per chat tool step. Tool inputs and outputs are included only with explicit AI content consent. */
export async function captureAiSpan(input: AiSpanInput): Promise<void> {
  if (!projectToken() || !input.userId) return;
  const consent = await resolveCaptureConsent(input.userId, input.accountRole);
  if (!consent?.metadata || !input.userId) return;
  const properties: Record<string, unknown> = {
    $ai_trace_id: input.traceId,
    $ai_parent_id: input.traceId,
    $ai_span_id: randomUUID(),
    $ai_span_name: input.tool,
    $ai_latency: input.latencyMs / 1000,
    ...(cleanSessionId(input.chatSessionId) ? { $ai_session_id: cleanSessionId(input.chatSessionId) } : {}),
    ...(input.error
      ? { $ai_is_error: true, $ai_error: redactSecrets(input.error).slice(0, 200) }
      : {}),
  };
  if (consent.content) {
    if (input.input !== undefined) properties.$ai_input_state = sanitizeContent(input.input);
    if (input.output !== undefined) properties.$ai_output_state = sanitizeContent(input.output);
  }
  captureAiEvent(input.userId, "$ai_span", properties);
}

/** Consent-gated server conversion event; fire-and-forget and never awaited by payment fulfilment. */
export async function captureServerConversion(
  event: Extract<ClientEventName, "credits_purchased">,
  userId: string,
  properties: Record<string, unknown>,
): Promise<void> {
  try {
    if (!userId || !projectToken()) return;
    if (!(await hasActiveConsent(userId, "WEB_ANALYTICS"))) return;
    const ph = getClient();
    if (!ph) return;
    ph.capture({
      distinctId: userId,
      event,
      properties: sanitizeEventProperties(event, properties),
    });
  } catch {
    // Analytics must never affect payment fulfillment.
  }
}
