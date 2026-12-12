/** Copilots manager types, option lists and small pure helpers. */
import {
  Activity, PenLine, Search, ShieldCheck, Upload, Workflow as WorkflowIcon,
} from "lucide-react";
import type { SelectOption } from "@/components/shared/select-with-custom";
import type { AiModelInfo } from "@/lib/ai/providers";

export type AgentRow = {
  key: string;
  name: string;
  type: string;
  description: string;
  instructions: string | null;
  model: string;
  params: string | null;
  status: string;
  costLimitUsd: number;
  tokensUsed: number;
  costUsd: number;
  runCount: number;
  successCount: number;
  failureCount: number;
  lastRunAt: string | null;
  lastError: string | null;
};

export const TYPE_ICON: Record<string, typeof Search> = {
  RESEARCH: Search,
  CONTENT: PenLine,
  QUALITY: ShieldCheck,
  PUBLISHING: Upload,
  MONITORING: Activity,
  ORCHESTRATION: WorkflowIcon,
};

/** Run-parameter kinds per copilot key and market topics — shared with the API validation. */
export { MARKET_TOPICS, PARAM_FIELDS, type ParamKind } from "@/lib/automation/agent-params";

/** Preset cost limits (USD) offered in the Configure dialog — custom amounts still possible. */
export const COST_PRESETS: SelectOption[] = [
  { value: "0.5", label: "$0.50 — trial run" },
  { value: "1", label: "$1 — light usage" },
  { value: "2", label: "$2 — default" },
  { value: "5", label: "$5 — regular use" },
  { value: "10", label: "$10 — heavy use" },
  { value: "25", label: "$25 — power user" },
  { value: "50", label: "$50 — effectively unlimited" },
];

/** Items-per-run presets for the news researcher (validated 1–4 on the API). */
export const MAX_ITEMS_OPTIONS: { value: string; label: string }[] = [
  { value: "1", label: "1 item — lightest run, lowest token use" },
  { value: "2", label: "2 items — balanced (default)" },
  { value: "3", label: "3 items — broader coverage" },
  { value: "4", label: "4 items — maximum coverage per run" },
];

/** Map platform model registry entries to dropdown options with pricing hints. */
export function modelSelectOptions(models: AiModelInfo[]): SelectOption[] {
  return models.map((model) => ({
    value: model.id,
    label: model.label ?? model.id,
    hint:
      typeof model.promptPrice === "number" && typeof model.completionPrice === "number"
        ? `$${model.promptPrice}/M tokens in · $${model.completionPrice}/M out`
        : undefined,
  }));
}

/** Run params as edited in the Configure dialog (`topics` is a comma-separated list). */
export type ParamsState = { maxItems: string; topics: string; topic: string };

export const DEFAULT_PARAMS: ParamsState = { maxItems: "2", topics: "", topic: "" };

/** Configure-dialog params from a copilot's saved `params` JSON (defaults when missing or malformed). */
export function paramsFromRow(row: AgentRow): ParamsState {
  const params = { ...DEFAULT_PARAMS };
  if (row.params) {
    try {
      const saved = JSON.parse(row.params) as Record<string, unknown>;
      if (saved.maxItems != null) params.maxItems = String(saved.maxItems);
      if (Array.isArray(saved.topics)) params.topics = (saved.topics as string[]).join(", ");
      if (typeof saved.topic === "string") params.topic = saved.topic;
    } catch { /* default on malformed saved params */ }
  }
  return params;
}
