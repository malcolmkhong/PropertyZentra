/**
 * Copilot runner — executes one copilot (background AI agent) by key with real
 * research and AI calls through the central provider runtime, journals every
 * step and records runs, tokens and cost on its AiAgent row. Output lands in
 * the Approval Center; nothing is published silently unless the
 * `aiAutoPublish` setting is explicitly enabled.
 */
import { db } from "@/lib/core/db";
import { checkAiReadiness } from "@/lib/ai/runtime-config";
import { ServiceError, recordComponentStatus } from "@/lib/core/validation";
import type { AiCompletionUsage } from "@/lib/ai/runtime";
import { notifyAdmins } from "@/lib/notifications/notify";
import type { AgentAi } from "@/lib/automation/llm";
import { research, type SearchResult } from "@/lib/automation/research";
import type { CopilotHandler, CopilotRun, RunLog } from "./types";
import { researchCopilots } from "./research";
import { contentCopilots } from "./content";
import { monitoringCopilots } from "./monitoring";
import { errorMessage } from "@/lib/core/api-client";

export type { RunLog } from "./types";

const COPILOTS: Record<string, CopilotHandler> = { ...researchCopilots, ...contentCopilots, ...monitoringCopilots };

/** Copilots that call the AI provider — checked up front so a missing provider is reported before any other work */
const LLM_AGENTS = new Set(["news_research", "blog_writer", "market_research", "fact_checker", "seo_optimizer", "content_editor", "geo_aeo"]);

/** True when this copilot needs an AI provider before it can run. */
export function isLlmAgent(key: string): boolean {
  return LLM_AGENTS.has(key);
}

async function trackAgent(key: string, ok: boolean, tokens: number, costUsd: number, error?: string) {
  try {
    await db.aiAgent.update({
      where: { key },
      data: {
        runCount: { increment: 1 },
        successCount: ok ? { increment: 1 } : undefined,
        failureCount: ok ? undefined : { increment: 1 },
        tokensUsed: { increment: tokens },
        costUsd: { increment: Math.round(costUsd * 1000000) / 1000000 },
        lastRunAt: new Date(),
        status: ok ? "IDLE" : "ERROR",
        lastError: ok ? null : (error ?? "Run failed").slice(0, 400),
      },
    });
  } catch {
    // agent row may not exist in a fresh DB — ignore tracking failures
  }
}

/**
 * Execute one agent by key. Returns the number of produced items.
 */
export async function runAgent(
  key: string,
  params: Record<string, unknown> = {},
  logs: RunLog[] = []
): Promise<number> {
  const push = (level: RunLog["level"], message: string) =>
    logs.push({ ts: new Date().toISOString(), agentKey: key, level, message });

  const agent = await db.aiAgent.findUnique({ where: { key } });
  if (!agent) throw new ServiceError(`Unknown agent: ${key}`, 404, { code: "COPILOT_NOT_FOUND", component: "copilots" });
  if (agent.status === "PAUSED") throw new ServiceError(`Agent ${agent.name} is paused`, 400, { code: "COPILOT_PAUSED", component: "copilots" });
  if (agent.costUsd >= agent.costLimitUsd) throw new ServiceError(`Agent ${agent.name} reached its cost limit (US$${agent.costLimitUsd})`, 400, { code: "COPILOT_COST_LIMIT", component: "copilots" });
  if (LLM_AGENTS.has(key)) {
    const readiness = await checkAiReadiness(undefined, agent.model.trim() || undefined);
    if (!readiness.ok) {
      await recordComponentStatus({ id: "ai:provider", area: "AI", label: "AI provider configuration", stage: "config", status: "misconfigured", code: "AI_NOT_READY", message: readiness.message });
      throw new ServiceError(readiness.message, 503, { stage: "config", code: "AI_NOT_READY", component: "copilots" });
    }
  }

  await db.aiAgent.update({ where: { key }, data: { status: "RUNNING", lastError: null } });
  push("INFO", `Agent started: ${agent.name}`);

  let tokens = 0;
  let costUsd = 0;
  const addUsage = (usage: AiCompletionUsage, cost: number | null) => {
    tokens += usage.promptTokens + usage.completionTokens;
    if (cost !== null) costUsd += cost;
  };
  const ai: AgentAi = { agentKey: key, model: agent.model.trim(), instructions: agent.instructions };
  const search = async (query: string, num: number): Promise<SearchResult[]> => {
    const outcome = await research(query, num, ai);
    addUsage(outcome.usage, outcome.costUsd);
    if (outcome.warning) push("WARN", outcome.warning);
    push("INFO", `${outcome.results.length} result(s) via ${outcome.via}`);
    return outcome.results;
  };
  try {
    const handler = COPILOTS[key];
    if (!handler) throw new Error(`Agent "${key}" has no executable implementation`);
    const run: CopilotRun = { key, params, ai, logs, push, search, addUsage, runAgent };
    const items = await handler(run);

    push("INFO", `Agent finished: ${items} item(s) produced`);
    await trackAgent(key, true, tokens, costUsd);
    void recordComponentStatus({ id: "copilots", area: "AI", label: "Copilots", stage: "execution", status: "ok", message: `Copilot "${agent.name}" completed.` });
    return items;
  } catch (e) {
    const message = errorMessage(e, "Unknown error");
    push("ERROR", message);
    await trackAgent(key, false, tokens, costUsd, message);
    void recordComponentStatus({ id: "copilots", area: "AI", label: "Copilots", stage: "execution", status: "failing", code: "COPILOT_FAILED", message: `${agent.name}: ${message}`.slice(0, 400) });
    // Proactively tell admins — failures must never be silent.
    await notifyAdmins(
      `Copilot "${agent.name}" run failed`,
      message,
      "/admin/copilots"
    );
    throw e;
  }
}
