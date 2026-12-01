"use client";

import { useState } from "react";
import { toast } from "sonner";
import {
  Activity, Bot, Loader2, Pause, PenLine, Play, PlayCircle, Search, Settings2,
  ShieldCheck, Upload, Workflow as WorkflowIcon,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Card, CardContent } from "@/components/ui/card";
import { SelectWithCustom, type SelectOption } from "@/components/shared/select-with-custom";
import { EmptyState } from "@/components/shared/empty-state";
import { PageGuide } from "@/components/shared/page-guide";
import { BLOG_TOPIC_PRESETS } from "@/lib/automation/agent-params";
import type { AiModelInfo } from "@/lib/ai-providers";
import { timeAgo, labelize } from "@/lib/format";
import { cn } from "@/lib/utils";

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

const PIPELINE = ["Research Sources", "Copilots", "Workflows", "Approval Center", "Published content"];

const TYPE_ICON: Record<string, typeof Search> = {
  RESEARCH: Search,
  CONTENT: PenLine,
  QUALITY: ShieldCheck,
  PUBLISHING: Upload,
  MONITORING: Activity,
  ORCHESTRATION: WorkflowIcon,
};

const STATUS_BADGE: Record<string, string> = {
  IDLE: "border-transparent bg-muted text-muted-foreground",
  RUNNING: "border-bronze-100 bg-bronze-50 text-bronze-dark animate-pulse",
  PAUSED: "border-transparent bg-charcoal text-white",
  ERROR: "border-transparent bg-destructive text-white",
};

/** Run-parameter hints per copilot key — only the settings that actually change behaviour. */
const PARAM_FIELDS: Record<string, { kind: "maxItems" | "topics" | "topic" }> = {
  news_research: { kind: "maxItems" },
  blog_writer: { kind: "topics" },
  market_research: { kind: "topic" },
};

/** Preset cost limits (USD) offered in the Configure dialog — custom amounts still possible. */
const COST_PRESETS: SelectOption[] = [
  { value: "0.5", label: "$0.50 — trial run" },
  { value: "1", label: "$1 — light usage" },
  { value: "2", label: "$2 — default" },
  { value: "5", label: "$5 — regular use" },
  { value: "10", label: "$10 — heavy use" },
  { value: "25", label: "$25 — power user" },
  { value: "50", label: "$50 — effectively unlimited" },
];

/** Items-per-run presets for the news researcher (validated 1–4 on the API). */
const MAX_ITEMS_OPTIONS: { value: string; label: string }[] = [
  { value: "1", label: "1 item — lightest run, lowest token use" },
  { value: "2", label: "2 items — balanced (default)" },
  { value: "3", label: "3 items — broader coverage" },
  { value: "4", label: "4 items — maximum coverage per run" },
];

/** Map platform model registry entries to dropdown options with pricing hints. */
function modelSelectOptions(models: AiModelInfo[]): SelectOption[] {
  return models.map((m) => ({
    value: m.id,
    label: m.label ?? m.id,
    hint:
      typeof m.promptPrice === "number" && typeof m.completionPrice === "number"
        ? `$${m.promptPrice}/M tokens in · $${m.completionPrice}/M out`
        : undefined,
  }));
}

const MARKET_TOPICS = [
  { value: "napic_release", label: "NAPIC market report releases" },
  { value: "banking_rates", label: "Bank home-loan rates" },
  { value: "weekly_digest", label: "Weekly market digest" },
];

async function apiJson<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, { headers: { "Content-Type": "application/json" }, ...init });
  const data = (await res.json().catch(() => ({}))) as { error?: string } & T;
  if (!res.ok) throw new Error(data.error || `Request failed (${res.status})`);
  return data;
}

type ParamsState = { maxItems: string; topics: string; topic: string };

function paramsFromRow(row: AgentRow | null): ParamsState {
  let maxItems = "2", topics = "", topic = "";
  if (row?.params) {
    try {
      const p = JSON.parse(row.params) as Record<string, unknown>;
      if (p.maxItems != null) maxItems = String(p.maxItems);
      if (Array.isArray(p.topics)) topics = (p.topics as string[]).join(", ");
      if (typeof p.topic === "string") topic = p.topic;
    } catch { /* default on malformed saved params */ }
  }
  return { maxItems, topics, topic };
}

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
  const [cfgInstructions, setCfgInstructions] = useState("");
  const [cfgModel, setCfgModel] = useState(platformModel);
  const [cfgCost, setCfgCost] = useState("10");
  const [cfgParams, setCfgParams] = useState<ParamsState>({ maxItems: "2", topics: "", topic: "" });
  const [customTopic, setCustomTopic] = useState("");
  const [savingCfg, setSavingCfg] = useState(false);
  const [busyKey, setBusyKey] = useState<string | null>(null);

  const modelChoices = modelSelectOptions(modelOptions);
  const selectedTopics = cfgParams.topics.split(",").map((t) => t.trim()).filter(Boolean);

  const counts = {
    IDLE: agents.filter((a) => a.status === "IDLE").length,
    RUNNING: agents.filter((a) => a.status === "RUNNING").length,
    PAUSED: agents.filter((a) => a.status === "PAUSED").length,
    ERROR: agents.filter((a) => a.status === "ERROR").length,
  };

  function openConfigure(a: AgentRow) {
    setConfiguring(a);
    setCfgInstructions(a.instructions ?? "");
    setCfgModel(a.model || platformModel);
    setCfgCost(String(a.costLimitUsd));
    setCfgParams(paramsFromRow(a));
    setCustomTopic("");
  }

  async function saveConfig() {
    if (!configuring) return;
    const cost = Number(cfgCost);
    if (Number.isNaN(cost) || cost < 0) { toast.error("Cost limit must be a non-negative number"); return; }
    // Build the params payload only for copilots that actually read run params.
    const paramKind = PARAM_FIELDS[configuring.key]?.kind;
    let params: Record<string, unknown> | null = null;
    if (paramKind === "maxItems") {
      const mi = Number(cfgParams.maxItems);
      if (!Number.isInteger(mi) || mi < 1 || mi > 4) { toast.error("Items per run must be an integer between 1 and 4"); return; }
      params = { maxItems: mi };
    } else if (paramKind === "topics") {
      const list = cfgParams.topics.split(",").map((t) => t.trim()).filter(Boolean);
      if (list.length === 0) params = null; // fall back to the built-in topic rotation
      else params = { topics: list };
    } else if (paramKind === "topic") {
      params = cfgParams.topic ? { topic: cfgParams.topic } : null;
    }
    setSavingCfg(true);
    try {
      const data = await apiJson<{ item: AgentRow }>(`/api/admin/copilots/${configuring.key}`, {
        method: "PATCH",
        body: JSON.stringify({
          instructions: cfgInstructions,
          model: cfgModel.trim() || platformModel,
          costLimitUsd: cost,
          ...(paramKind ? { params } : {}),
        }),
      });
      setAgents((list) => list.map((a) => (a.key === data.item.key ? { ...a, ...data.item } : a)));
      toast.success(`${configuring.name} configuration saved`, {
        description: "The next run uses the new settings — nothing else changes.",
      });
      setConfiguring(null);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Save failed");
    } finally {
      setSavingCfg(false);
    }
  }

  async function setPaused(a: AgentRow, paused: boolean) {
    setBusyKey(a.key);
    try {
      const data = await apiJson<{ item: AgentRow }>(`/api/admin/copilots/${a.key}`, {
        method: "PATCH",
        body: JSON.stringify({ status: paused ? "PAUSED" : "IDLE" }),
      });
      setAgents((list) => list.map((x) => (x.key === data.item.key ? { ...x, ...data.item } : x)));
      toast.success(paused
        ? `${a.name} paused — scheduled workflows will skip it until you unpause`
        : `${a.name} unpaused — it participates in scheduled workflows again`);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Status update failed");
    } finally {
      setBusyKey(null);
    }
  }

  async function runNow(a: AgentRow) {
    setBusyKey(a.key);
    try {
      const data = await apiJson<{ ok: boolean; items: number; logs: { message: string; level: string }[] }>(
        `/api/admin/copilots/${a.key}/run`,
        { method: "POST" }
      );
      const firstMsg = [...data.logs].reverse().find((l) => l.message)?.message;
      toast.success(`${a.name} finished: ${data.items} item(s) produced`, {
        description: firstMsg ?? "Output is queued in the Approval Center; full trace is in System Logs.",
        action: { label: "Review output", onClick: () => { window.location.href = "/admin/approvals"; } },
      });
      const refreshed = await apiJson<{ items: AgentRow[] }>("/api/admin/copilots?pageSize=100");
      setAgents(refreshed.items);
    } catch (e) {
      // Surface the REAL backend error (provider missing, cost limit reached, paused...)
      toast.error(`${a.name} run failed`, {
        description: e instanceof Error ? e.message : "Unknown error",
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

  const paramKind = configuring ? PARAM_FIELDS[configuring.key]?.kind : undefined;

  function toggleTopic(topic: string) {
    const next = selectedTopics.includes(topic)
      ? selectedTopics.filter((t) => t !== topic)
      : [...selectedTopics, topic];
    setCfgParams({ ...cfgParams, topics: next.join(", ") });
  }

  function addCustomTopic() {
    const t = customTopic.trim();
    if (!t) return;
    if (!selectedTopics.includes(t)) setCfgParams({ ...cfgParams, topics: [...selectedTopics, t].join(", ") });
    setCustomTopic("");
  }

  return (
    <div className="flex flex-col gap-4">
      <PageGuide
        storageKey="copilots"
        step={2}
        pipelineSteps={PIPELINE}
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
        <Badge variant="outline" className={STATUS_BADGE.IDLE}>Idle: {counts.IDLE}</Badge>
        <Badge variant="outline" className={STATUS_BADGE.RUNNING}>Running: {counts.RUNNING}</Badge>
        <Badge variant="outline" className={STATUS_BADGE.PAUSED}>Paused: {counts.PAUSED}</Badge>
        <Badge variant="outline" className={STATUS_BADGE.ERROR}>Error: {counts.ERROR}</Badge>
      </div>

      {/* Agent grid */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
        {agents.map((a) => {
          const Icon = TYPE_ICON[a.type] ?? Bot;
          const successRate = a.runCount > 0 ? Math.round((a.successCount / a.runCount) * 100) : null;
          const isRunning = a.status === "RUNNING";
          return (
            <Card key={a.key} className="flex flex-col rounded-lg border bg-card shadow-sm">
              <CardContent className="flex flex-1 flex-col gap-3 p-4">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md bg-bronze-50">
                      <Icon className="h-4.5 w-4.5 text-bronze-dark" />
                    </span>
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold">{a.name}</p>
                      <code className="text-[11px] text-muted-foreground">{a.key}</code>
                    </div>
                  </div>
                  <Badge variant="outline" className={cn(STATUS_BADGE[a.status])}>{labelize(a.status)}</Badge>
                </div>

                <p className="line-clamp-2 text-xs leading-relaxed text-muted-foreground" title={a.description}>{a.description}</p>

                <div className="grid grid-cols-2 gap-x-3 gap-y-1 rounded-md border bg-muted/40 px-3 py-2 text-xs">
                  <span className="text-muted-foreground">Runs</span>
                  <span className="text-right font-mono">{a.runCount}</span>
                  <span className="text-muted-foreground">Success rate</span>
                  <span className="text-right font-mono">{successRate == null ? "—" : `${successRate}%`}</span>
                  <span className="text-muted-foreground">Tokens</span>
                  <span className="text-right font-mono">{a.tokensUsed.toLocaleString("en-MY")}</span>
                  <span className="text-muted-foreground">Cost (limit ${a.costLimitUsd})</span>
                  <span className="text-right font-mono">${a.costUsd.toFixed(2)}</span>
                  <span className="text-muted-foreground">Last run</span>
                  <span className="text-right">{timeAgo(a.lastRunAt)}</span>
                </div>

                {a.instructions && (
                  <p className="line-clamp-2 border-l-2 border-bronze-100 pl-2 text-xs italic text-muted-foreground" title={a.instructions}>
                    {a.instructions}
                  </p>
                )}

                {a.status === "ERROR" && a.lastError && (
                  <p className="rounded-md border border-destructive/30 bg-destructive/5 px-2.5 py-1.5 text-xs text-destructive" title={a.lastError}>
                    Last error: {a.lastError.slice(0, 140)}
                  </p>
                )}

                <div className="mt-auto flex flex-wrap items-center gap-1.5 pt-1">
                  <Button variant="outline" size="sm" className="h-8" onClick={() => openConfigure(a)}>
                    <Settings2 className="h-3.5 w-3.5" /> Configure
                  </Button>
                  {a.status === "PAUSED" ? (
                    <Button
                      variant="outline"
                      size="sm"
                      className="h-8"
                      disabled={busyKey === a.key}
                      onClick={() => setPaused(a, false)}
                      title="Re-enables this copilot for scheduled workflows. It does not execute anything by itself — use Run now for that."
                    >
                      {busyKey === a.key ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Play className="h-3.5 w-3.5" />}
                      Unpause
                    </Button>
                  ) : (
                    <Button
                      variant="outline"
                      size="sm"
                      className="h-8"
                      disabled={busyKey === a.key || isRunning}
                      onClick={() => setPaused(a, true)}
                      title="Skips this copilot in scheduled workflows until unpaused. Running manually is still possible."
                    >
                      {busyKey === a.key ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Pause className="h-3.5 w-3.5" />}
                      Pause
                    </Button>
                  )}
                  <Button
                    variant="outline"
                    size="sm"
                    className="h-8 text-bronze-dark hover:bg-bronze-50"
                    disabled={busyKey === a.key}
                    onClick={() => runNow(a)}
                    title="Runs this copilot once now with its saved settings. Output queues in the Approval Center."
                  >
                    {busyKey === a.key ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <PlayCircle className="h-3.5 w-3.5" />} Run now
                  </Button>
                </div>
              </CardContent>
            </Card>
          );
        })}
      </div>

      {/* Configure dialog */}
      <Dialog open={configuring !== null} onOpenChange={(o) => { if (!o) setConfiguring(null); }}>
        <DialogContent className="max-h-[92vh] max-w-lg overflow-y-auto scrollbar-thin">
          <DialogHeader>
            <DialogTitle className="font-serif">Configure: {configuring?.name}</DialogTitle>
            <DialogDescription>
              These settings take effect on the copilot&apos;s next run. Saving changes nothing that is already queued for approval.
            </DialogDescription>
          </DialogHeader>
          <div className="grid gap-4">
            <div className="grid gap-1.5">
              <Label htmlFor="ag-instructions">Instructions</Label>
              <Textarea
                id="ag-instructions"
                rows={7}
                className="font-mono text-xs"
                value={cfgInstructions}
                onChange={(e) => setCfgInstructions(e.target.value)}
                placeholder="System instructions for this agent"
              />
              <p className="text-xs text-muted-foreground">
                Extra standing guidance added to the copilot&apos;s built-in prompt — e.g. &quot;prefer sources ending in .gov.my&quot; or
                &quot;keep summaries under 120 words&quot;. Leave empty to use the built-in behaviour.
              </p>
            </div>

            {paramKind === "maxItems" && (
              <div className="grid gap-1.5">
                <Label htmlFor="ag-maxitems">Items per run</Label>
                <Select value={cfgParams.maxItems} onValueChange={(v) => setCfgParams({ ...cfgParams, maxItems: v })}>
                  <SelectTrigger id="ag-maxitems" aria-label="Items per run"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {MAX_ITEMS_OPTIONS.map((o) => (
                      <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <p className="text-xs text-muted-foreground">
                  How many news items this researcher collects per run (1–4). More items means higher token use per run.
                </p>
              </div>
            )}

            {paramKind === "topics" && (
              <div className="grid gap-1.5">
                <Label>Topics</Label>
                <div className="flex flex-wrap gap-1.5 rounded-lg border bg-muted/30 p-2.5">
                  {BLOG_TOPIC_PRESETS.map((t) => {
                    const active = selectedTopics.includes(t.value);
                    return (
                      <button
                        key={t.value}
                        type="button"
                        onClick={() => toggleTopic(t.value)}
                        aria-pressed={active}
                        title={t.value}
                        className={cn(
                          "inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] transition-colors",
                          active
                            ? "border-primary bg-primary text-primary-foreground"
                            : "border-border bg-card text-foreground hover:border-primary/50 hover:bg-primary/5",
                        )}
                      >
                        {t.label}
                      </button>
                    );
                  })}
                  {selectedTopics.filter((t) => !BLOG_TOPIC_PRESETS.some((p) => p.value === t)).map((t) => (
                    <button
                      key={t}
                      type="button"
                      onClick={() => toggleTopic(t)}
                      aria-pressed
                      title={t}
                      className="inline-flex items-center gap-1 rounded-full border border-primary bg-primary text-primary-foreground px-2.5 py-1 text-[11px]"
                    >
                      <span className="max-w-56 truncate">{t}</span>
                    </button>
                  ))}
                  <div className="flex w-full items-center gap-1.5 pt-1">
                    <Input
                      id="ag-topic-custom"
                      aria-label="Add a custom topic"
                      value={customTopic}
                      onChange={(e) => setCustomTopic(e.target.value)}
                      onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); addCustomTopic(); } }}
                      placeholder="Add your own topic and press Enter…"
                      className="h-8 flex-1 text-xs"
                    />
                    <Button type="button" variant="outline" size="sm" className="h-8 shrink-0" onClick={addCustomTopic} disabled={!customTopic.trim()}>
                      Add
                    </Button>
                  </div>
                </div>
                <p className="text-xs text-muted-foreground">
                  Click to toggle topics — the blog writer picks one per run from the selected list. With nothing selected the built-in rotation is used.
                </p>
              </div>
            )}

            {paramKind === "topic" && (
              <div className="grid gap-1.5">
                <Label htmlFor="ag-topic">Research focus</Label>
                <Select value={cfgParams.topic || "auto"} onValueChange={(v) => setCfgParams({ ...cfgParams, topic: v === "auto" ? "" : v })}>
                  <SelectTrigger id="ag-topic" aria-label="Research focus"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="auto">Auto — rotate daily</SelectItem>
                    {MARKET_TOPICS.map((t) => (
                      <SelectItem key={t.value} value={t.value}>{t.label}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <p className="text-xs text-muted-foreground">
                  What the market researcher looks into on each run. Auto rotates between NAPIC releases, bank rates and the weekly digest.
                </p>
              </div>
            )}

            <div className="grid gap-1.5">
              <Label htmlFor="ag-model">Model</Label>
              <SelectWithCustom
                id="ag-model"
                ariaLabel="Model"
                value={cfgModel}
                onChange={setCfgModel}
                options={modelChoices}
                customItemLabel="Type a custom model id…"
                customPlaceholder="e.g. glm-4.6"
                selectPlaceholder={`Platform default (${platformModel})`}
                emptyHint={`No models registered for the platform AI provider — configure one in Settings → AI provider, or type a custom id. Platform default: ${platformModel}`}
                className="font-mono text-xs"
              />
              <p className="text-xs text-muted-foreground">The AI engine used for this copilot. Changing it applies from the next run.</p>
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="ag-cost">Cost limit (USD)</Label>
              <SelectWithCustom
                id="ag-cost"
                ariaLabel="Cost limit in US dollars"
                value={cfgCost}
                onChange={setCfgCost}
                options={COST_PRESETS}
                customItemLabel="Type a custom amount…"
                customPlaceholder="e.g. 15"
                selectPlaceholder="Select a cost limit"
                customInputType="number"
              />
              <p className="text-xs text-muted-foreground">Lifetime spend cap. When reached the copilot refuses to run until you raise it — nothing is charged beyond it.</p>
            </div>

            <p className="rounded-md border bg-muted/40 px-3 py-2 text-xs text-muted-foreground">
              <span className="font-semibold text-foreground">What happens when you save: </span>
              settings are stored immediately and used from the next run — either when a workflow triggers it or when you press
              Run now. Every run still queues its output in the Approval Center for review.
            </p>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setConfiguring(null)} disabled={savingCfg}>Cancel</Button>
            <Button onClick={saveConfig} disabled={savingCfg}>
              {savingCfg && <Loader2 className="h-4 w-4 animate-spin" />} Save configuration
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
