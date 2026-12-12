"use client";

/** One assistant card: on/off, where it appears, models, price and the last 30 days of use. */
import { AlertTriangle, Loader2, Settings2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Switch } from "@/components/ui/switch";
import { formatCredits, formatTokens, formatUsd } from "@/lib/core/format";
import { AUTO_MODEL, type AdminAssistantView, type AdminModelChoice } from "@/lib/ai/assistants/types";
import { cn } from "@/lib/core/utils";
import { ASSISTANT_PLACES } from "@/lib/ai/assistants/defaults";
import { ASSISTANT_ICON, modelName, priceSummary } from "./assistants-types";

/** "Auto · MiniMax-M2, claude-sonnet-4-5" or "MiniMax-M2 (+1)" — the default first. */
function modelsSummary(view: AdminAssistantView, choices: AdminModelChoice[]): string {
  const { models, defaultModel } = view.profile;
  const names = models.map((model) => choices.find((choice) => choice.ref === model.ref)?.model ?? model.ref);
  if (defaultModel === AUTO_MODEL) return `Auto · ${names.join(", ")}`;
  const others = models.length - 1;
  const main = modelName(defaultModel, choices);
  return others > 0 ? `${main} (+${others})` : main;
}

export function AssistantCard({
  view,
  choices,
  exemptRoles,
  busy,
  onToggle,
  onConfigure,
}: {
  view: AdminAssistantView;
  choices: AdminModelChoice[];
  /** roles exempt from credits (Settings → Credits & payments) */
  exemptRoles: string[];
  /** the on/off switch is saving */
  busy: boolean;
  onToggle: (view: AdminAssistantView, enabled: boolean) => void;
  onConfigure: (view: AdminAssistantView) => void;
}) {
  const { profile, usage30d } = view;
  const Icon = ASSISTANT_ICON[profile.key];
  const switchId = `assistant-on-${profile.key}`;
  return (
    <Card className={cn("flex flex-col rounded-lg border bg-card shadow-sm", !profile.enabled && "bg-muted/30")}>
      <CardContent className="flex flex-1 flex-col gap-3 p-4">
        <div className="flex items-start justify-between gap-2">
          <div className="flex min-w-0 items-center gap-2.5">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md bg-bronze-50">
              <Icon className="h-4.5 w-4.5 text-bronze-dark" />
            </span>
            <div className="min-w-0">
              <p className="truncate font-serif text-base font-semibold">{profile.name}</p>
              <p className="truncate text-xs text-muted-foreground">
                {ASSISTANT_PLACES[profile.key]} · {profile.tools.length} tools
              </p>
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-1.5">
            {busy && <Loader2 className="h-3.5 w-3.5 animate-spin text-muted-foreground" aria-hidden />}
            <label htmlFor={switchId} className="text-xs font-medium text-muted-foreground">{profile.enabled ? "On" : "Off"}</label>
            <Switch
              id={switchId}
              checked={profile.enabled}
              disabled={busy}
              onCheckedChange={(checked) => onToggle(view, checked)}
              aria-label={`${profile.name} on`}
              className="data-[state=checked]:bg-bronze"
            />
          </div>
        </div>

        <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1 text-xs">
          <dt className="text-muted-foreground">{profile.models.length > 1 ? "Models" : "Model"}</dt>
          <dd className="truncate text-right font-medium" title={modelsSummary(view, choices)}>{modelsSummary(view, choices)}</dd>
          <dt className="text-muted-foreground">Price</dt>
          <dd className="truncate text-right font-medium">{priceSummary(profile, choices, exemptRoles)}</dd>
        </dl>

        <div className="grid grid-cols-2 gap-x-3 gap-y-1 rounded-md border bg-muted/40 px-3 py-2 text-xs">
          <span className="col-span-2 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">Last 30 days</span>
          <span className="text-muted-foreground">Messages</span>
          <span className="text-right font-mono">{usage30d.messages.toLocaleString("en-MY")}</span>
          <span className="text-muted-foreground">Tokens</span>
          <span className="text-right font-mono">{formatTokens(usage30d.tokens)}</span>
          <span className="text-muted-foreground">Credits charged</span>
          <span className="text-right font-mono">{formatCredits(usage30d.creditsSen)}</span>
          <span className="text-muted-foreground">Provider cost</span>
          <span className="text-right font-mono">{formatUsd(usage30d.costUsd)}</span>
        </div>

        {view.unavailableModels.length > 0 && (
          <p className="flex items-start gap-1.5 rounded-md border border-amber-300 bg-amber-50 px-2.5 py-1.5 text-xs text-amber-900">
            <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden />
            <span>
              {view.unavailableModels.length === 1 ? "1 allowed model is" : `${view.unavailableModels.length} allowed models are`} no longer offered
              ({view.unavailableModels.join(", ")}). Replies use the default instead.
            </span>
          </p>
        )}

        <div className="mt-auto flex items-center justify-between gap-2 pt-1">
          {!profile.enabled ? (
            <Badge variant="outline" className="border-transparent bg-muted text-muted-foreground">Hidden from users</Badge>
          ) : (
            <span />
          )}
          <Button variant="outline" size="sm" className="h-8" onClick={() => onConfigure(view)}>
            <Settings2 className="h-3.5 w-3.5" /> Configure
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}
