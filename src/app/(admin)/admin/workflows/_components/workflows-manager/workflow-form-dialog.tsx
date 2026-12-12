"use client";

/** Create / edit workflow dialog: settings, steps builder and sources builder. */
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { Checkbox } from "@/components/ui/checkbox";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { SelectWithCustom } from "@/components/shared/select-with-custom";
import {
  INTERVAL_PRESETS, RETRY_OPTIONS, TIMEOUT_PRESETS, humanInterval,
  type FormState, type WorkflowRow,
} from "./workflows-types";

export function WorkflowFormDialog({
  open,
  onClose,
  editingRow,
  form,
  setField,
  agentOptions,
  sourceOptions,
  selectedAgents,
  selectedSources,
  toggleAgent,
  toggleSource,
  saving,
  onSave,
}: {
  open: boolean;
  onClose: () => void;
  editingRow: WorkflowRow | null;
  form: FormState;
  setField: <K extends keyof FormState>(key: K, value: FormState[K]) => void;
  agentOptions: { key: string; name: string }[];
  sourceOptions: string[];
  selectedAgents: string[];
  selectedSources: string[];
  toggleAgent: (key: string, checked: boolean | "indeterminate") => void;
  toggleSource: (name: string, checked: boolean | "indeterminate") => void;
  saving: boolean;
  onSave: () => void;
}) {
  return (
    <Dialog open={open} onOpenChange={(isOpen) => { if (!isOpen) onClose(); }}>
      <DialogContent className="max-h-[92vh] max-w-2xl overflow-y-auto scrollbar-thin">
        <DialogHeader>
          <DialogTitle className="font-serif">{editingRow ? `Edit workflow: ${editingRow.name}` : "New workflow"}</DialogTitle>
          <DialogDescription>
            Chain agents into a pipeline. Checked agents run in the order they were selected; checked sources constrain research inputs.
          </DialogDescription>
        </DialogHeader>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <div className="grid gap-1.5 md:col-span-2">
            <Label htmlFor="wf-name">Name *</Label>
            <Input id="wf-name" value={form.name} onChange={(e) => setField("name", e.target.value)} />
          </div>
          <div className="grid gap-1.5 md:col-span-2">
            <Label htmlFor="wf-desc">Description</Label>
            <Textarea id="wf-desc" rows={2} value={form.description} onChange={(e) => setField("description", e.target.value)} />
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="wf-trigger">Trigger</Label>
            <Select value={form.trigger} onValueChange={(v) => setField("trigger", v)}>
              <SelectTrigger id="wf-trigger" aria-label="Trigger"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="MANUAL">Manual</SelectItem>
                <SelectItem value="SCHEDULE">Schedule</SelectItem>
              </SelectContent>
            </Select>
            <p className="text-xs text-muted-foreground">Manual = only runs when someone presses Run. Schedule = runs automatically every interval while Active.</p>
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="wf-interval">Interval</Label>
            <SelectWithCustom
              id="wf-interval"
              ariaLabel="Schedule interval"
              value={form.intervalMinutes}
              onChange={(v) => setField("intervalMinutes", v)}
              options={INTERVAL_PRESETS}
              customItemLabel="Type a custom interval (minutes)…"
              customPlaceholder="e.g. 45"
              selectPlaceholder="Select an interval"
              customInputType="number"
              disabled={form.trigger !== "SCHEDULE"}
            />
            {form.trigger === "SCHEDULE" && Number(form.intervalMinutes) > 0 && (
              <p className="text-xs text-muted-foreground">Runs {humanInterval(Number(form.intervalMinutes))}.</p>
            )}
            {form.trigger !== "SCHEDULE" && <p className="text-xs text-muted-foreground">Only used when the trigger is Schedule.</p>}
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="wf-status">Status</Label>
            <Select value={form.status} onValueChange={(v) => setField("status", v)}>
              <SelectTrigger id="wf-status" aria-label="Status"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="ACTIVE">Active</SelectItem>
                <SelectItem value="PAUSED">Paused</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div className="grid gap-1.5">
              <Label htmlFor="wf-timeout">Timeout</Label>
              <SelectWithCustom
                id="wf-timeout"
                ariaLabel="Run timeout in minutes"
                value={form.timeoutMinutes}
                onChange={(v) => setField("timeoutMinutes", v)}
                options={TIMEOUT_PRESETS}
                customItemLabel="Type a custom timeout (minutes)…"
                customPlaceholder="e.g. 25"
                selectPlaceholder="Select a timeout"
                customInputType="number"
              />
              <p className="text-xs text-muted-foreground">Max minutes one execution may take before it is stopped and marked failed (1–240).</p>
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="wf-retries">Max retries</Label>
              <Select value={form.maxRetries} onValueChange={(v) => setField("maxRetries", v)}>
                <SelectTrigger id="wf-retries" aria-label="Max retries"><SelectValue /></SelectTrigger>
                <SelectContent>
                  {RETRY_OPTIONS.map((option) => (
                    <SelectItem key={option.value} value={option.value}>{option.label}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <p className="text-xs text-muted-foreground">How many times a failed step is re-attempted before the run is marked PARTIAL/FAILED.</p>
            </div>
          </div>
          <div className="flex items-center justify-between rounded-lg border bg-muted/40 px-3 py-2.5 md:col-span-2">
            <div>
              <Label htmlFor="wf-approval" className="text-sm">Require approval</Label>
              <p className="text-xs text-muted-foreground">Routes every item this workflow produces to the Approval Center before anything can go live. Recommended — leave on unless you have a specific reason.</p>
            </div>
            <Switch id="wf-approval" checked={form.requireApproval} onCheckedChange={(v) => setField("requireApproval", v)} />
          </div>

          {/* Steps builder */}
          <div className="grid gap-2 md:col-span-2">
            <Label>Steps — agents in execution order ({selectedAgents.length} selected)</Label>
            <p className="text-xs text-muted-foreground">Tick copilots in the order they should run — the # badge shows the execution position. Each step runs only after the previous one finishes.</p>
            <div className="max-h-44 overflow-y-auto scrollbar-thin rounded-lg border p-2">
              <div className="grid grid-cols-1 gap-1 sm:grid-cols-2">
                {agentOptions.map((agent) => {
                  const stepIndex = selectedAgents.indexOf(agent.key);
                  return (
                    <label key={agent.key} className="flex items-center gap-2 rounded-md px-2 py-1.5 text-sm hover:bg-muted cursor-pointer">
                      <Checkbox
                        checked={stepIndex >= 0}
                        onCheckedChange={(checked) => toggleAgent(agent.key, checked)}
                        aria-label={`Include agent ${agent.name}`}
                      />
                      <span className="min-w-0 flex-1 truncate">{agent.name}</span>
                      {stepIndex >= 0 && (
                        <Badge variant="outline" className="font-mono text-[10px]">#{stepIndex + 1}</Badge>
                      )}
                    </label>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Sources builder */}
          <div className="grid gap-2 md:col-span-2">
            <Label>Sources ({selectedSources.length} selected)</Label>
            <p className="text-xs text-muted-foreground">Constrains this pipeline&apos;s research to the ticked sources from Research Sources. Leave empty to allow all registered sources.</p>
            <div className="max-h-40 overflow-y-auto scrollbar-thin rounded-lg border p-2">
              <div className="grid grid-cols-1 gap-1 sm:grid-cols-2">
                {sourceOptions.map((name) => (
                  <label key={name} className="flex items-center gap-2 rounded-md px-2 py-1.5 text-sm hover:bg-muted cursor-pointer">
                    <Checkbox
                      checked={selectedSources.includes(name)}
                      onCheckedChange={(checked) => toggleSource(name, checked)}
                      aria-label={`Include source ${name}`}
                    />
                    <span className="min-w-0 flex-1 truncate" title={name}>{name}</span>
                  </label>
                ))}
              </div>
            </div>
          </div>
        </div>

        <p className="rounded-md border bg-muted/40 px-3 py-2 text-xs text-muted-foreground">
          <span className="font-semibold text-foreground">What happens when you save: </span>
          the workflow is updated immediately — Active scheduled workflows get a fresh “Next run” time and the step order applies to the next execution. Run history is kept.
        </p>

        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={saving}>Cancel</Button>
          <Button onClick={onSave} disabled={saving}>
            {saving && <Loader2 className="h-4 w-4 animate-spin" />}
            {editingRow ? "Save changes" : "Create workflow"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
