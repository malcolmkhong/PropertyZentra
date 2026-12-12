/** Contract between the copilot runner (index.ts) and each copilot implementation. */
import type { AiCompletionUsage } from "@/lib/ai/runtime";
import type { AgentAi } from "@/lib/automation/llm";
import type { SearchResult } from "@/lib/automation/research";

export type RunLog = { ts: string; agentKey: string; level: "INFO" | "WARN" | "ERROR"; message: string };

export type CopilotRun = {
  key: string;
  params: Record<string, unknown>;
  ai: AgentAi;
  /** shared run journal (workflow runs pass theirs in) */
  logs: RunLog[];
  /** add a line to the run journal for this copilot */
  push: (level: RunLog["level"], message: string) => void;
  /** web search / source feeds — usage is accounted automatically */
  search: (query: string, num: number) => Promise<SearchResult[]>;
  /** account tokens and cost of an AI call */
  addUsage: (usage: AiCompletionUsage, costUsd: number | null) => void;
  /** run another copilot (orchestrator delegation) */
  runAgent: (key: string, params?: Record<string, unknown>, logs?: RunLog[]) => Promise<number>;
};

/** One copilot: does its job and returns the number of produced items. */
export type CopilotHandler = (run: CopilotRun) => Promise<number>;
