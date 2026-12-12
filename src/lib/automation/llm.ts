/**
 * Structured AI calls for the copilots, through the central provider runtime
 * (src/lib/ai/runtime.ts → runAiCompletion: provider, usage ledger, cost).
 */
import { runAiCompletion } from "@/lib/ai/runtime";
import type { AiCompletionUsage } from "@/lib/ai/runtime";
import { errorMessage } from "@/lib/core/api-client";

export const ZERO_USAGE: AiCompletionUsage = { promptTokens: 0, completionTokens: 0, estimated: false };

/** Per-copilot AI settings from its AiAgent row (Configure dialog) */
export type AgentAi = {
  agentKey: string;
  /** "" = the platform model selected in Settings → AI provider */
  model: string;
  instructions: string | null;
};

/**
 * One structured LLM call through the central provider runtime. Returns the
 * parsed JSON payload (both flattened for direct field access and under
 * `parsed`) plus the recorded usage so agent runs can accumulate real
 * token/cost numbers. The copilot's own instructions are appended after the
 * built-in system prompt, and its own model (if set) overrides the platform
 * model. `network` asks the provider to use its live web search (only honoured
 * when the provider supports it and network access is enabled).
 */
export async function llmJson<T extends object>(
  system: string,
  user: string,
  operation: string,
  ai: AgentAi,
  network = false,
): Promise<T & { parsed: T; usage: AiCompletionUsage; costUsd: number | null }> {
  const extra = (ai.instructions ?? "").trim();
  const fullSystem = extra
    ? `${system}\n\nAdditional standing instructions from the administrator (follow them unless they conflict with the rules above):\n${extra}`
    : system;
  let result: Awaited<ReturnType<typeof runAiCompletion>>;
  try {
    result = await runAiCompletion({
      system: fullSystem,
      prompt: user,
      operation,
      temperature: 0.3,
      network,
      agentKey: ai.agentKey,
      model: ai.model || undefined,
    });
  } catch (e) {
    const message = errorMessage(e, "AI request failed");
    if (ai.model) {
      throw new Error(`${message} — this copilot is set to its own model "${ai.model}"; change it in Configure or switch back to the platform default.`);
    }
    throw e;
  }
  const raw = result.text;
  // extract first JSON object/array from the response
  const start = raw.indexOf("{");
  const startArr = raw.indexOf("[");
  const from = startArr >= 0 && (startArr < start || start < 0) ? startArr : start;
  if (from < 0) throw new Error("LLM returned no JSON payload");
  const slice = raw.slice(from);
  for (let end = slice.length; end > 1; end--) {
    const candidate = slice.slice(0, end).trim();
    if (!candidate.endsWith("}") && !candidate.endsWith("]")) continue;
    try {
      const parsed = JSON.parse(candidate) as T;
      return {
        ...parsed,
        parsed,
        usage: { promptTokens: result.usage.promptTokens, completionTokens: result.usage.completionTokens, estimated: result.usage.estimated },
        costUsd: result.costUsd,
      };
    } catch {
      continue;
    }
  }
  throw new Error("LLM returned unparseable JSON");
}
