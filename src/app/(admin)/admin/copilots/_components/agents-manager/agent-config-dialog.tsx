"use client";

/** Configure dialog for one copilot: instructions, run params, model and cost limit. */
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { SelectWithCustom, type SelectOption } from "@/components/shared/select-with-custom";
import { BLOG_TOPIC_PRESETS } from "@/lib/automation/agent-params";
import { cn } from "@/lib/core/utils";
import {
  COST_PRESETS, MARKET_TOPICS, MAX_ITEMS_OPTIONS,
  type AgentRow, type ParamKind, type ParamsState,
} from "./agents-types";

export function AgentConfigDialog({
  configuring,
  onClose,
  paramKind,
  instructions,
  setInstructions,
  model,
  setModel,
  costLimit,
  setCostLimit,
  params,
  setParams,
  customTopic,
  setCustomTopic,
  selectedTopics,
  toggleTopic,
  addCustomTopic,
  modelChoices,
  platformModel,
  saving,
  onSave,
}: {
  configuring: AgentRow | null;
  onClose: () => void;
  paramKind: ParamKind | undefined;
  instructions: string;
  setInstructions: (v: string) => void;
  model: string;
  setModel: (v: string) => void;
  costLimit: string;
  setCostLimit: (v: string) => void;
  params: ParamsState;
  setParams: (v: ParamsState) => void;
  customTopic: string;
  setCustomTopic: (v: string) => void;
  selectedTopics: string[];
  toggleTopic: (topic: string) => void;
  addCustomTopic: () => void;
  modelChoices: SelectOption[];
  platformModel: string;
  saving: boolean;
  onSave: () => void;
}) {
  return (
    <Dialog open={configuring !== null} onOpenChange={(open) => { if (!open) onClose(); }}>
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
              value={instructions}
              onChange={(e) => setInstructions(e.target.value)}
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
              <Select value={params.maxItems} onValueChange={(v) => setParams({ ...params, maxItems: v })}>
                <SelectTrigger id="ag-maxitems" aria-label="Items per run"><SelectValue /></SelectTrigger>
                <SelectContent>
                  {MAX_ITEMS_OPTIONS.map((option) => (
                    <SelectItem key={option.value} value={option.value}>{option.label}</SelectItem>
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
                {BLOG_TOPIC_PRESETS.map((preset) => {
                  const active = selectedTopics.includes(preset.value);
                  return (
                    <button
                      key={preset.value}
                      type="button"
                      onClick={() => toggleTopic(preset.value)}
                      aria-pressed={active}
                      title={preset.value}
                      className={cn(
                        "inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] transition-colors",
                        active
                          ? "border-primary bg-primary text-primary-foreground"
                          : "border-border bg-card text-foreground hover:border-primary/50 hover:bg-primary/5",
                      )}
                    >
                      {preset.label}
                    </button>
                  );
                })}
                {selectedTopics.filter((topic) => !BLOG_TOPIC_PRESETS.some((preset) => preset.value === topic)).map((topic) => (
                  <button
                    key={topic}
                    type="button"
                    onClick={() => toggleTopic(topic)}
                    aria-pressed
                    title={topic}
                    className="inline-flex items-center gap-1 rounded-full border border-primary bg-primary text-primary-foreground px-2.5 py-1 text-[11px]"
                  >
                    <span className="max-w-56 truncate">{topic}</span>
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
              <Select value={params.topic || "auto"} onValueChange={(v) => setParams({ ...params, topic: v === "auto" ? "" : v })}>
                <SelectTrigger id="ag-topic" aria-label="Research focus"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="auto">Auto — rotate daily</SelectItem>
                  {MARKET_TOPICS.map((topic) => (
                    <SelectItem key={topic.value} value={topic.value}>{topic.label}</SelectItem>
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
              value={model}
              onChange={setModel}
              options={modelChoices}
              customItemLabel="Type a custom model id…"
              customPlaceholder="Exact model id of the platform provider"
              selectPlaceholder={platformModel ? `Platform default (${platformModel})` : "Platform default (not set)"}
              emptyHint={`No models registered for the platform AI provider — configure one in Settings → AI provider, or type a custom id.${platformModel ? ` Platform default: ${platformModel}` : ""}`}
              className="font-mono text-xs"
            />
            <p className="text-xs text-muted-foreground">
              Leave on platform default to always follow the model chosen in Settings → AI provider. A model picked here stays
              fixed for this copilot — change it if you switch provider.
              {model.trim() !== "" && (
                <>
                  {" "}
                  <button type="button" className="font-medium text-primary underline-offset-2 hover:underline" onClick={() => setModel("")}>
                    Use platform default
                  </button>
                </>
              )}
            </p>
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="ag-cost">Cost limit (USD)</Label>
            <SelectWithCustom
              id="ag-cost"
              ariaLabel="Cost limit in US dollars"
              value={costLimit}
              onChange={setCostLimit}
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
          <Button variant="outline" onClick={onClose} disabled={saving}>Cancel</Button>
          <Button onClick={onSave} disabled={saving}>
            {saving && <Loader2 className="h-4 w-4 animate-spin" />} Save configuration
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
