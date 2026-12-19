/**
 * The AI calls of one chat turn (split from chat-engine.ts): one completion per step, retried once
 * after a short pause when it fails or comes back empty, with the provider's reasoning streamed live
 * (`reasoning_delta`) and the turn's usage summed (cost, tokens, model, usage-ledger rows). A
 * platform that is not set up for AI ends the turn at once (ChatTurnError, cause not_set_up); a
 * stopped turn starts no retry.
 */
import { isAiSetupError, type AiCompletionResult, type RunAiCompletionOptions, type UsageLogRef } from "@/lib/ai/runtime";
import { conservativeAiCostUsd } from "@/lib/ai/providers";
import { maskSecrets } from "@/lib/ai/tools/executors";
import { errorMessage } from "@/lib/core/api-client";
import { liveReasoning } from "@/lib/ai/chat-live-reasoning";
import { clip } from "@/lib/ai/chat-protocol";
import type { ChatLanguage } from "@/lib/ai/chat-language";
import { unavailableMessage } from "@/lib/ai/chat-replies";

/** Longest provider reasoning kept per step (the rest is cut with an ellipsis). */
export const REASONING_MAX_CHARS = 1500;
/** Pause before the one retry of an empty or failed completion. */
const RETRY_BACKOFF_MS = 1500;

/**
 * Nothing could be done this turn: the AI provider failed (SMALL-GAPS G14). `message` is the
 * friendly line for the user; `detail` is the provider's own error (admins / logs / incident only);
 * `notSetUp` marks a platform without a usable provider, key or model.
 */
export class ChatTurnError extends Error {
  readonly code = "AI_UNAVAILABLE";
  constructor(message: string, readonly detail: string, readonly language: ChatLanguage, readonly notSetUp = false) {
    super(message);
  }
}

/** What the turn's completions used so far (the route charges credits on it). */
export type TurnUsage = { costUsd: number; promptTokens: number; completionTokens: number; /** prompt tokens read from the provider's cache */ cachedTokens: number; model: string; usageLogs: UsageLogRef[]; /** the provider's last error (failed turns, admins only) */ lastError: string };

/** Progress events the completer reports (a subset of ChatTurnEvent). */
type CompletionEvent = { type: "thinking" } | { type: "reasoning_delta"; step: number; text: string };

export type StepCompleterOptions = {
  complete: (options: RunAiCompletionOptions) => Promise<AiCompletionResult>;
  sleep: (ms: number) => Promise<void>;
  /** the request of every completion (the `messages` array grows as the turn goes on) */
  request: Omit<RunAiCompletionOptions, "operation" | "onReasoningDelta">;
  report: (event: CompletionEvent) => void;
  /** stream the provider's reasoning (a live view is listening) */
  live: boolean;
  secrets: string[];
  /** the step the reasoning belongs to (= the number of finished steps) */
  currentStep: () => number;
  isStopped: () => boolean;
  /** a retry happened (meta.engineChecks "retry") */
  onRetry: () => void;
  language: ChatLanguage;
};

export function createStepCompleter(options: StepCompleterOptions) {
  const usage: TurnUsage = { costUsd: 0, promptTokens: 0, completionTokens: 0, cachedTokens: 0, model: "", usageLogs: [], lastError: "" };

  /** One completion, retried once when it fails or comes back empty; null when both attempts failed. */
  const completeStep = async (operation: string): Promise<AiCompletionResult | null> => {
    for (let attempt = 0; attempt < 2; attempt++) {
      options.report({ type: "thinking" });
      // a live view wants the reasoning as it is generated (each attempt starts it afresh after `thinking`)
      const step = options.currentStep();
      const live = options.live ? liveReasoning(REASONING_MAX_CHARS, options.secrets, (text) => options.report({ type: "reasoning_delta", step, text })) : undefined;
      try {
        const result = await options.complete({ ...options.request, operation, ...(live ? { onReasoningDelta: live.push } : {}) });
        live?.flush();
        usage.costUsd += result.costUsd ?? conservativeAiCostUsd(result.usage.promptTokens, result.usage.completionTokens);
        usage.promptTokens += result.usage.promptTokens;
        usage.completionTokens += result.usage.completionTokens;
        usage.cachedTokens += result.usage.cachedTokens ?? 0;
        usage.model = result.model;
        if (result.usageLogId) usage.usageLogs.push({ id: result.usageLogId, tokens: result.usage.promptTokens + result.usage.completionTokens });
        if (result.text.trim()) return result;
        usage.lastError = "the provider returned an empty completion";
      } catch (e) {
        if (isAiSetupError(e)) throw new ChatTurnError(unavailableMessage(options.language), e.message, options.language, true);
        usage.lastError = errorMessage(e, "Provider error");
      }
      if (options.isStopped()) return null;
      if (attempt === 0) {
        options.onRetry();
        await options.sleep(RETRY_BACKOFF_MS);
      }
    }
    return null;
  };

  return { completeStep, usage };
}

/** Provider reasoning as stored and shown: trimmed to REASONING_MAX_CHARS and with known secrets masked. */
export function readableReasoning(reasoning: string | undefined, secrets: string[]): string | undefined {
  if (!reasoning?.trim()) return undefined;
  return maskSecrets(clip(reasoning, REASONING_MAX_CHARS), secrets);
}
