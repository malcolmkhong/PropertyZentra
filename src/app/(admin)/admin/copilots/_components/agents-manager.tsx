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
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Card, CardContent } from "@/components/ui/card";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { EmptyState } from "@/components/shared/empty-state";
import { timeAgo, labelize } from "@/lib/format";
import { cn } from "@/lib/utils";

export type AgentRow = {
  key: string;
  name: string;
  type: string;
  description: string;
  instructions: string | null;
  model: string;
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


async function apiJson<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, { headers: { "Content-Type": "application/json" }, ...init });
  const data = (await res.json().catch(() => ({}))) as { error?: string } & T;
  if (!res.ok) throw new Error(data.error || `Request failed (${res.status})`);
  return data;
}

export function AgentsManager({ initialItems }: { initialItems: AgentRow[] }) {
  const [agents, setAgents] = useState<AgentRow[]>(initialItems);
  const [configuring, setConfiguring] = useState<AgentRow | null>(null);
  const [cfgInstructions, setCfgInstructions] = useState("");
  const [cfgModel, setCfgModel] = useState("glm-4.6");
  const [cfgCost, setCfgCost] = useState("10");
  const [savingCfg, setSavingCfg] = useState(false);
  const [busyKey, setBusyKey] = useState<string | null>(null);

  const counts = {
    IDLE: agents.filter((a) => a.status === "IDLE").length,
    RUNNING: agents.filter((a) => a.status === "RUNNING").length,
    PAUSED: agents.filter((a) => a.status === "PAUSED").length,
    ERROR: agents.filter((a) => a.status === "ERROR").length,
  };

  function openConfigure(a: AgentRow) {
    setConfiguring(a);
    setCfgInstructions(a.instructions ?? "");
    setCfgModel(a.model);
    setCfgCost(String(a.costLimitUsd));
  }

  async function saveConfig() {
    if (!configuring) return;
    const cost = Number(cfgCost);
    if (Number.isNaN(cost) || cost < 0) { toast.error("Cost limit must be a non-negative number"); return; }
    setSavingCfg(true);
    try {
      const data = await apiJson<{ item: AgentRow }>(`/api/admin/copilots/${configuring.key}`, {
        method: "PATCH",
        body: JSON.stringify({ instructions: cfgInstructions, model: cfgModel.trim() || "glm-4.6", costLimitUsd: cost }),
      });
      setAgents((list) => list.map((a) => (a.key === data.item.key ? { ...a, ...data.item } : a)));
      toast.success(`${configuring.name} configuration saved`);
      setConfiguring(null);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Save failed");
    } finally {
      setSavingCfg(false);
    }
  }

  async function setStatus(a: AgentRow, status: string) {
    setBusyKey(a.key);
    try {
      const data = await apiJson<{ item: AgentRow }>(`/api/admin/copilots/${a.key}`, {
        method: "PATCH",
        body: JSON.stringify({ status }),
      });
      setAgents((list) => list.map((x) => (x.key === data.item.key ? { ...x, ...data.item } : x)));
      toast.success(`${a.name}: ${labelize(status)}`);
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

  return (
    <div className="flex flex-col gap-4">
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

      {/* Note card */}
      <Alert className="border-bronze-100 bg-bronze-50/60">
        <Bot className="h-4 w-4 text-bronze-dark" />
        <AlertDescription className="text-sm text-bronze-dark">
          Each copilot runs real research via the backend engine (web search + LLM). Output is queued in the Approval Center for human review before anything is published. Full traces are in System Logs.
        </AlertDescription>
      </Alert>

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
                  <span className="text-muted-foreground">Cost</span>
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
                      onClick={() => setStatus(a, "IDLE")}
                    >
                      {busyKey === a.key ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Play className="h-3.5 w-3.5" />}
                      Resume
                    </Button>
                  ) : (
                    <Button
                      variant="outline"
                      size="sm"
                      className="h-8"
                      disabled={busyKey === a.key || isRunning}
                      onClick={() => setStatus(a, "PAUSED")}
                    >
                      {busyKey === a.key ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Pause className="h-3.5 w-3.5" />}
                      Pause
                    </Button>
                  )}
                  <Button variant="outline" size="sm" className="h-8 text-bronze-dark hover:bg-bronze-50" disabled={busyKey === a.key} onClick={() => runNow(a)}>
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
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle className="font-serif">Configure: {configuring?.name}</DialogTitle>
            <DialogDescription>
              Instructions guide the copilot&apos;s behaviour, model selects the inference engine, and the cost limit caps spend per month.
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
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div className="grid gap-1.5">
                <Label htmlFor="ag-model">Model</Label>
                <Input id="ag-model" value={cfgModel} onChange={(e) => setCfgModel(e.target.value)} className="font-mono text-xs" />
              </div>
              <div className="grid gap-1.5">
                <Label htmlFor="ag-cost">Cost limit (USD)</Label>
                <Input id="ag-cost" type="number" min={0} step="0.5" value={cfgCost} onChange={(e) => setCfgCost(e.target.value)} />
              </div>
            </div>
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
