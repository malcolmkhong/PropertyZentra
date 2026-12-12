"use client";

/** One copilot card: identity, lifetime stats and Configure / Pause / Run now actions. */
import { Bot, Loader2, Pause, Play, PlayCircle, Settings2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { timeAgo, labelize } from "@/lib/core/format";
import { COPILOT_STATUS_BADGE } from "@/lib/core/status-badges";
import { TYPE_ICON, type AgentRow } from "./agents-types";

export function AgentCard({
  agent,
  busyKey,
  onConfigure,
  onSetPaused,
  onRunNow,
}: {
  agent: AgentRow;
  busyKey: string | null;
  onConfigure: (agent: AgentRow) => void;
  onSetPaused: (agent: AgentRow, paused: boolean) => void;
  onRunNow: (agent: AgentRow) => void;
}) {
  const Icon = TYPE_ICON[agent.type] ?? Bot;
  const successRate = agent.runCount > 0 ? Math.round((agent.successCount / agent.runCount) * 100) : null;
  const isRunning = agent.status === "RUNNING";
  const isBusy = busyKey === agent.key;
  return (
    <Card className="flex flex-col rounded-lg border bg-card shadow-sm">
      <CardContent className="flex flex-1 flex-col gap-3 p-4">
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md bg-bronze-50">
              <Icon className="h-4.5 w-4.5 text-bronze-dark" />
            </span>
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold">{agent.name}</p>
              <code className="text-[11px] text-muted-foreground">{agent.key}</code>
            </div>
          </div>
          <Badge variant="outline" className={COPILOT_STATUS_BADGE[agent.status]}>{labelize(agent.status)}</Badge>
        </div>

        <p className="line-clamp-2 text-xs leading-relaxed text-muted-foreground" title={agent.description}>{agent.description}</p>

        <div className="grid grid-cols-2 gap-x-3 gap-y-1 rounded-md border bg-muted/40 px-3 py-2 text-xs">
          <span className="text-muted-foreground">Runs</span>
          <span className="text-right font-mono">{agent.runCount}</span>
          <span className="text-muted-foreground">Success rate</span>
          <span className="text-right font-mono">{successRate == null ? "—" : `${successRate}%`}</span>
          <span className="text-muted-foreground">Tokens</span>
          <span className="text-right font-mono">{agent.tokensUsed.toLocaleString("en-MY")}</span>
          <span className="text-muted-foreground">Cost (limit ${agent.costLimitUsd})</span>
          <span className="text-right font-mono">${agent.costUsd.toFixed(2)}</span>
          <span className="text-muted-foreground">Last run</span>
          <span className="text-right">{timeAgo(agent.lastRunAt)}</span>
        </div>

        {agent.instructions && (
          <p className="line-clamp-2 border-l-2 border-bronze-100 pl-2 text-xs italic text-muted-foreground" title={agent.instructions}>
            {agent.instructions}
          </p>
        )}

        {agent.status === "ERROR" && agent.lastError && (
          <p className="rounded-md border border-destructive/30 bg-destructive/5 px-2.5 py-1.5 text-xs text-destructive" title={agent.lastError}>
            Last error: {agent.lastError.slice(0, 140)}
          </p>
        )}

        <div className="mt-auto flex flex-wrap items-center gap-1.5 pt-1">
          <Button variant="outline" size="sm" className="h-8" onClick={() => onConfigure(agent)}>
            <Settings2 className="h-3.5 w-3.5" /> Configure
          </Button>
          {agent.status === "PAUSED" ? (
            <Button
              variant="outline"
              size="sm"
              className="h-8"
              disabled={isBusy}
              onClick={() => onSetPaused(agent, false)}
              title="Re-enables this copilot for scheduled workflows. It does not execute anything by itself — use Run now for that."
            >
              {isBusy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Play className="h-3.5 w-3.5" />}
              Unpause
            </Button>
          ) : (
            <Button
              variant="outline"
              size="sm"
              className="h-8"
              disabled={isBusy || isRunning}
              onClick={() => onSetPaused(agent, true)}
              title="Skips this copilot in scheduled workflows until unpaused. Running manually is still possible."
            >
              {isBusy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Pause className="h-3.5 w-3.5" />}
              Pause
            </Button>
          )}
          <Button
            variant="outline"
            size="sm"
            className="h-8 text-bronze-dark hover:bg-bronze-50"
            disabled={isBusy}
            onClick={() => onRunNow(agent)}
            title="Runs this copilot once now with its saved settings. Output queues in the Approval Center."
          >
            {isBusy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <PlayCircle className="h-3.5 w-3.5" />} Run now
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}
