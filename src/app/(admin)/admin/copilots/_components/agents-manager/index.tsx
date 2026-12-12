"use client";

/** Copilots manager shell: state, API actions and page layout for /admin/copilots. */
import { useState } from "react";
import { toast } from "sonner";
import { Bot } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { EmptyState } from "@/components/shared/empty-state";
import { AI_PIPELINE_STEPS, PageGuide } from "@/components/shared/page-guide";
import type { AiModelInfo } from "@/lib/ai/providers";
import { apiJson, errorMessage } from "@/lib/core/api-client";
import { splitList } from "@/lib/core/format";
import { COPILOT_STATUS_BADGE } from "@/lib/core/status-badges";
import { AgentCard } from "./agent-card";
import { AgentConfigDialog } from "./agent-config-dialog";
import {
  DEFAULT_PARAMS, PARAM_FIELDS, modelSelectOptions, paramsFromRow,
  type AgentRow, type ParamsState,
} from "./agents-types";

export function AgentsManager({
  initialItems,
  modelOptions,
  platformModel,
}: {
  initialItems: AgentRow[];
  /** models available on the platform AI provider (synced cache or registry presets) */
  modelOptions: AiModelInfo[];
  /** the platform-wide default model id, used as fallback when a copilot has none */
  platformModel: string;
}) {
  const [agents, setAgents] = useState<AgentRow[]>(initialItems);
  const [configuring, setConfiguring] = useState<AgentRow | null>(null);
  const [configInstructions, setConfigInstructions] = useState("");
  // "" = follow the platform model selected in Settings → AI provider
  const [configModel, setConfigModel] = useState("");
  const [configCostLimit, setConfigCostLimit] = useState("10");
  const [configParams, setConfigParams] = useState<ParamsState>(DEFAULT_PARAMS);
  const [customTopic, setCustomTopic] = useState("");
  const [savingConfig, setSavingConfig] = useState(false);
  const [busyKey, setBusyKey] = useState<string | null>(null);

  const modelChoices = modelSelectOptions(modelOptions);
  const selectedTopics = splitList(configParams.topics);

  const statusCounts = {
    IDLE: agents.filter((agent) => agent.status === "IDLE").length,
    RUNNING: agents.filter((agent) => agent.status === "RUNNING").length,
    PAUSED: agents.filter((agent) => agent.status === "PAUSED").length,
    ERROR: agents.filter((agent) => agent.status === "ERROR").length,
  };

  /** Merge one updated copilot returned by the API into the list. */
  function replaceAgent(updated: AgentRow) {
    setAgents((list) => list.map((agent) => (agent.key === updated.key ? { ...agent, ...updated } : agent)));
  }

  function openConfigure(agent: AgentRow) {
    setConfiguring(agent);
    setConfigInstructions(agent.instructions ?? "");
    setConfigModel(agent.model || "");
    setConfigCostLimit(String(agent.costLimitUsd));
    setConfigParams(paramsFromRow(agent));
    setCustomTopic("");
  }

  async function saveConfig() {
    if (!configuring) return;
    const costLimitUsd = Number(configCostLimit);
    if (Number.isNaN(costLimitUsd) || costLimitUsd < 0) { toast.error("Cost limit must be a non-negative number"); return; }
    // Build the params payload only for copilots that actually read run params.
    const paramKind = PARAM_FIELDS[configuring.key]?.kind;
    let params: Record<string, unknown> | null = null;
    if (paramKind === "maxItems") {
      const maxItems = Number(configParams.maxItems);
      if (!Number.isInteger(maxItems) || maxItems < 1 || maxItems > 4) { toast.error("Items per run must be an integer between 1 and 4"); return; }
      params = { maxItems };
    } else if (paramKind === "topics") {
      // no topics selected → null: fall back to the built-in topic rotation
      params = selectedTopics.length > 0 ? { topics: selectedTopics } : null;
    } else if (paramKind === "topic") {
      params = configParams.topic ? { topic: configParams.topic } : null;
    }
    setSavingConfig(true);
    try {
      const data = await apiJson<{ item: AgentRow }>(`/api/admin/copilots/${configuring.key}`, {
        method: "PATCH",
        body: JSON.stringify({
          instructions: configInstructions,
          model: configModel.trim(),
          costLimitUsd,
          ...(paramKind ? { params } : {}),
        }),
      });
      replaceAgent(data.item);
      toast.success(`${configuring.name} configuration saved`, {
        description: "The next run uses the new settings — nothing else changes.",
      });
      setConfiguring(null);
    } catch (e) {
      toast.error(errorMessage(e, "Save failed"));
    } finally {
      setSavingConfig(false);
    }
  }

  async function setPaused(agent: AgentRow, paused: boolean) {
    setBusyKey(agent.key);
    try {
      const data = await apiJson<{ item: AgentRow }>(`/api/admin/copilots/${agent.key}`, {
        method: "PATCH",
        body: JSON.stringify({ status: paused ? "PAUSED" : "IDLE" }),
      });
      replaceAgent(data.item);
      toast.success(paused
        ? `${agent.name} paused — scheduled workflows will skip it until you unpause`
        : `${agent.name} unpaused — it participates in scheduled workflows again`);
    } catch (e) {
      toast.error(errorMessage(e, "Status update failed"));
    } finally {
      setBusyKey(null);
    }
  }

  async function runNow(agent: AgentRow) {
    setBusyKey(agent.key);
    try {
      const data = await apiJson<{ ok: boolean; items: number; logs: { message: string; level: string }[] }>(
        `/api/admin/copilots/${agent.key}/run`,
        { method: "POST" }
      );
      const lastLogMessage = [...data.logs].reverse().find((log) => log.message)?.message;
      toast.success(`${agent.name} finished: ${data.items} item(s) produced`, {
        description: lastLogMessage ?? "Output is queued in the Approval Center; full trace is in System Logs.",
        action: { label: "Review output", onClick: () => { window.location.href = "/admin/approvals"; } },
      });
      const refreshed = await apiJson<{ items: AgentRow[] }>("/api/admin/copilots?pageSize=100");
      setAgents(refreshed.items);
    } catch (e) {
      // Surface the REAL backend error (provider missing, cost limit reached, paused...)
      toast.error(`${agent.name} run failed`, {
        description: errorMessage(e, "Unknown error"),
        action: { label: "System Logs", onClick: () => { window.location.href = "/admin/logs"; } },
      });
    } finally {
      setBusyKey(null);
    }
  }

  if (agents.length === 0) {
    return (
      <EmptyState
        icon={Bot}
        title="No copilots registered"
        description="Copilot definitions come from the platform seed. Re-run the seed via the server terminal to restore them."
      />
    );
  }

  const configParamKind = configuring ? PARAM_FIELDS[configuring.key]?.kind : undefined;

  function setSelectedTopics(topics: string[]) {
    setConfigParams({ ...configParams, topics: topics.join(", ") });
  }

  function toggleTopic(topic: string) {
    setSelectedTopics(selectedTopics.includes(topic)
      ? selectedTopics.filter((selected) => selected !== topic)
      : [...selectedTopics, topic]);
  }

  function addCustomTopic() {
    const topic = customTopic.trim();
    if (!topic) return;
    if (!selectedTopics.includes(topic)) setSelectedTopics([...selectedTopics, topic]);
    setCustomTopic("");
  }

  return (
    <div className="flex flex-col gap-4">
      <PageGuide
        storageKey="copilots"
        step={2}
        pipelineSteps={AI_PIPELINE_STEPS}
        intro="Copilots are the platform's specialised AI workers — each one performs real web research and drafts output for human review."
        entries={[
          { q: "What does this page do?", a: "Each card is one copilot (news researcher, blog writer, fact checker, and so on). You configure how it behaves, pause or unpause it, and run it on demand." },
          { q: "What do the buttons do?", a: "Run now executes the copilot once right now — output lands in the Approval Center, never published directly. Pause stops it from being picked up by scheduled workflows; Unpause lets schedules use it again. Configure sets its instructions, model and limits." },
          { q: "What do the numbers mean?", a: "Runs / success rate / tokens / cost are lifetime statistics from real executions. Cost is capped by the limit you set in Configure — a copilot at its limit refuses to run until raised." },
          { q: "Where does the output go?", a: "Everything a copilot produces is a draft. It queues in the Approval Center for review and only goes live after approval — nothing publishes automatically." },
        ]}
        next={{ text: "Chain copilots into scheduled pipelines with workflows.", href: "/admin/workflows", label: "Open Workflows" }}
      />

      {/* Summary chips */}
      <div className="flex flex-wrap items-center gap-2">
        <Badge variant="outline" className="gap-1.5 border-transparent bg-muted text-muted-foreground">
          {agents.length} copilots
        </Badge>
        <Badge variant="outline" className={COPILOT_STATUS_BADGE.IDLE}>Idle: {statusCounts.IDLE}</Badge>
        <Badge variant="outline" className={COPILOT_STATUS_BADGE.RUNNING}>Running: {statusCounts.RUNNING}</Badge>
        <Badge variant="outline" className={COPILOT_STATUS_BADGE.PAUSED}>Paused: {statusCounts.PAUSED}</Badge>
        <Badge variant="outline" className={COPILOT_STATUS_BADGE.ERROR}>Error: {statusCounts.ERROR}</Badge>
      </div>

      {/* Agent grid */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
        {agents.map((agent) => (
          <AgentCard
            key={agent.key}
            agent={agent}
            busyKey={busyKey}
            onConfigure={openConfigure}
            onSetPaused={setPaused}
            onRunNow={runNow}
          />
        ))}
      </div>

      {/* Configure dialog */}
      <AgentConfigDialog
        configuring={configuring}
        onClose={() => setConfiguring(null)}
        paramKind={configParamKind}
        instructions={configInstructions}
        setInstructions={setConfigInstructions}
        model={configModel}
        setModel={setConfigModel}
        costLimit={configCostLimit}
        setCostLimit={setConfigCostLimit}
        params={configParams}
        setParams={setConfigParams}
        customTopic={customTopic}
        setCustomTopic={setCustomTopic}
        selectedTopics={selectedTopics}
        toggleTopic={toggleTopic}
        addCustomTopic={addCustomTopic}
        modelChoices={modelChoices}
        platformModel={platformModel}
        saving={savingConfig}
        onSave={saveConfig}
      />
    </div>
  );
}
