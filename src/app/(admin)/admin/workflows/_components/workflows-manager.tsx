"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import {
  CalendarClock, ChevronDown, ChevronRight, Hand, History, Loader2, Pencil, PlayCircle,
  Plus, Trash2, Workflow as WorkflowIcon,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { Checkbox } from "@/components/ui/checkbox";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { SelectWithCustom, type SelectOption } from "@/components/shared/select-with-custom";
import { EmptyState } from "@/components/shared/empty-state";
import { PageGuide } from "@/components/shared/page-guide";
import { formatDateTime, timeAgo, parseList, labelize } from "@/lib/format";
import { cn } from "@/lib/utils";

export type RunRow = {
  id: string;
  status: string;
  trigger: string;
  startedAt: string;
  finishedAt: string | null;
  durationMs: number | null;
  itemsCreated: number;
  summary: string | null;
  error: string | null;
};

export type WorkflowRow = {
  id: string;
  name: string;
  description: string | null;
  trigger: string;
  intervalMinutes: number | null;
  status: string;
  requireApproval: boolean;
  timeoutMinutes: number;
  maxRetries: number;
  steps: string;
  sourceNames: string | null;
  lastRunAt: string | null;
  nextRunAt: string | null;
  createdAt: string;
  runs: RunRow[];
};

const RUN_BADGE: Record<string, string> = {
  RUNNING: "border-bronze-100 bg-bronze-50 text-bronze-dark animate-pulse",
  SUCCESS: "border-transparent bg-emerald-700 text-white",
  FAILED: "border-transparent bg-destructive text-white",
  PARTIAL: "border-bronze-100 bg-bronze-50 text-bronze-dark",
};

function humanInterval(m: number): string {
  if (m % 1440 === 0) { const d = m / 1440; return `every ${d} day${d > 1 ? "s" : ""}`; }
  if (m % 60 === 0) { const h = m / 60; return `every ${h} hour${h > 1 ? "s" : ""}`; }
  return `every ${m} minute${m > 1 ? "s" : ""}`;
}

/** Preset schedule intervals (minutes) — custom minute values remain possible via the escape hatch. */
const INTERVAL_PRESETS: SelectOption[] = [
  { value: "15", label: "Every 15 minutes", hint: "high-frequency monitoring" },
  { value: "30", label: "Every 30 minutes", hint: "frequent updates" },
  { value: "60", label: "Hourly", hint: "common for news digests" },
  { value: "120", label: "Every 2 hours", hint: "default" },
  { value: "360", label: "Every 6 hours", hint: "≈4 runs a day" },
  { value: "720", label: "Every 12 hours", hint: "twice a day" },
  { value: "1440", label: "Daily", hint: "once a day — economical" },
  { value: "2880", label: "Every 2 days" },
  { value: "10080", label: "Weekly", hint: "weekly summary runs" },
  { value: "43200", label: "Monthly", hint: "30-day cycle" },
];

/** Preset run timeouts (minutes) — a run exceeding it is stopped and marked failed. */
const TIMEOUT_PRESETS: SelectOption[] = [
  { value: "5", label: "5 minutes", hint: "short single-step runs" },
  { value: "10", label: "10 minutes", hint: "default" },
  { value: "15", label: "15 minutes" },
  { value: "20", label: "20 minutes" },
  { value: "30", label: "30 minutes" },
  { value: "45", label: "45 minutes" },
  { value: "60", label: "1 hour", hint: "multi-step pipelines" },
  { value: "90", label: "90 minutes" },
  { value: "120", label: "2 hours" },
  { value: "240", label: "4 hours", hint: "maximum allowed" },
];

/** Preset retry counts — a failed step is re-attempted up to N times. */
const RETRY_OPTIONS: { value: string; label: string }[] = [
  { value: "0", label: "0 — no retries, fail fast" },
  { value: "1", label: "1 retry (default)" },
  { value: "2", label: "2 retries" },
  { value: "3", label: "3 retries" },
  { value: "5", label: "5 retries" },
  { value: "10", label: "10 retries — maximum" },
];

function humanDuration(ms: number | null): string {
  if (ms == null) return "—";
  if (ms < 1000) return `${ms}ms`;
  if (ms < 60000) return `${(ms / 1000).toFixed(1)}s`;
  const m = Math.floor(ms / 60000);
  const s = Math.round((ms % 60000) / 1000);
  return `${m}m ${String(s).padStart(2, "0")}s`;
}

async function apiJson<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, { headers: { "Content-Type": "application/json" }, ...init });
  const data = (await res.json().catch(() => ({}))) as { error?: string } & T;
  if (!res.ok) throw new Error(data.error || `Request failed (${res.status})`);
  return data;
}

type FormState = {
  name: string; description: string; trigger: string; intervalMinutes: string;
  status: string; requireApproval: boolean; timeoutMinutes: string; maxRetries: string;
};

const EMPTY_FORM: FormState = {
  name: "", description: "", trigger: "MANUAL", intervalMinutes: "120",
  status: "ACTIVE", requireApproval: true, timeoutMinutes: "10", maxRetries: "1",
};

function formFromRow(row: WorkflowRow): FormState {
  return {
    name: row.name,
    description: row.description ?? "",
    trigger: row.trigger,
    intervalMinutes: row.intervalMinutes ? String(row.intervalMinutes) : "120",
    status: row.status,
    requireApproval: row.requireApproval,
    timeoutMinutes: String(row.timeoutMinutes),
    maxRetries: String(row.maxRetries),
  };
}

export function WorkflowsManager({
  initialItems,
  agentOptions,
  sourceOptions,
}: {
  initialItems: WorkflowRow[];
  agentOptions: { key: string; name: string }[];
  sourceOptions: string[];
}) {
  const [items, setItems] = useState<WorkflowRow[]>(initialItems);
  const [editing, setEditing] = useState<"new" | WorkflowRow | null>(null);
  const [form, setForm] = useState<FormState>(EMPTY_FORM);
  const [selectedAgents, setSelectedAgents] = useState<string[]>([]);
  const [selectedSources, setSelectedSources] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [expanded, setExpanded] = useState<string | null>(null);
  const [deleteRow, setDeleteRow] = useState<WorkflowRow | null>(null);
  const mounted = useRef(false);

  const load = useCallback(async () => {
    try {
      const data = await apiJson<{ items: WorkflowRow[] }>("/api/admin/workflows?pageSize=100");
      setItems(data.items);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Failed to load workflows");
    }
  }, []);

  useEffect(() => {
    if (!mounted.current) { mounted.current = true; return; }
    load();
  }, [load]);

  function openNew() {
    setForm({ ...EMPTY_FORM });
    setSelectedAgents([]);
    setSelectedSources([]);
    setEditing("new");
  }

  function openEdit(row: WorkflowRow) {
    setForm(formFromRow(row));
    setSelectedAgents(parseList<{ agentKey: string }>(row.steps).map((s) => s.agentKey));
    setSelectedSources(parseList<string>(row.sourceNames));
    setEditing(row);
  }

  function setField<K extends keyof FormState>(key: K, value: FormState[K]) {
    setForm((f) => ({ ...f, [key]: value }));
  }

  function toggleAgent(key: string, checked: boolean | "indeterminate") {
    setSelectedAgents((list) => (checked ? (list.includes(key) ? list : [...list, key]) : list.filter((k) => k !== key)));
  }

  function toggleSource(name: string, checked: boolean | "indeterminate") {
    setSelectedSources((list) => (checked ? (list.includes(name) ? list : [...list, name]) : list.filter((n) => n !== name)));
  }

  async function save() {
    if (!form.name.trim()) { toast.error("Name is required"); return; }
    const interval = Number(form.intervalMinutes);
    if (form.trigger === "SCHEDULE" && (!Number.isInteger(interval) || interval < 1 || interval > 10080)) {
      toast.error("Interval must be between 1 and 10080 minutes for scheduled workflows");
      return;
    }
    const timeout = Number(form.timeoutMinutes);
    const retries = Number(form.maxRetries);
    if (!Number.isInteger(timeout) || timeout < 1 || timeout > 240) { toast.error("Timeout must be 1-240 minutes"); return; }
    if (!Number.isInteger(retries) || retries < 0 || retries > 10) { toast.error("Max retries must be 0-10"); return; }
    setSaving(true);
    try {
      const payload = {
        name: form.name.trim(),
        description: form.description.trim() || null,
        trigger: form.trigger,
        intervalMinutes: form.trigger === "SCHEDULE" ? interval : null,
        status: form.status,
        requireApproval: form.requireApproval,
        timeoutMinutes: timeout,
        maxRetries: retries,
        steps: selectedAgents.map((agentKey) => ({ agentKey, params: {} })),
        sourceNames: selectedSources,
      };
      if (editing === "new") {
        await apiJson("/api/admin/workflows", { method: "POST", body: JSON.stringify(payload) });
        toast.success(`Workflow created: ${payload.name}`);
      } else if (editing) {
        await apiJson(`/api/admin/workflows/${editing.id}`, { method: "PATCH", body: JSON.stringify(payload) });
        toast.success(`Workflow updated: ${payload.name}`);
      }
      setEditing(null);
      await load();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Save failed");
    } finally {
      setSaving(false);
    }
  }

  async function patch(row: WorkflowRow, body: Record<string, unknown>, successMsg: string) {
    setBusyId(row.id);
    try {
      const data = await apiJson<{ item: WorkflowRow }>(`/api/admin/workflows/${row.id}`, {
        method: "PATCH",
        body: JSON.stringify(body),
      });
      setItems((list) => list.map((w) => (w.id === row.id ? { ...w, ...data.item } : w)));
      toast.success(successMsg);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Update failed");
    } finally {
      setBusyId(null);
    }
  }

  async function runNow(row: WorkflowRow) {
    setBusyId(row.id);
    try {
      const data = await apiJson<{ ok: boolean; run: { id: string; status: string; itemsCreated: number; summary: string; error?: string } }>(
        `/api/admin/workflows/${row.id}/run`,
        { method: "POST" }
      );
      const run = data.run;
      if (run.status === "FAILED") {
        toast.error(`${row.name} run failed`, {
          description: run.error ?? "All steps failed — see run history for the full trace.",
        });
      } else if (run.status === "PARTIAL") {
        toast.warning(`${row.name} finished with partial success`, { description: run.summary });
      } else {
        toast.success(`${row.name} finished`, { description: run.summary });
      }
      await load();
    } catch (e) {
      // Surface the REAL backend error instead of a fake "in progress" message.
      toast.error(`${row.name} run failed`, {
        description: e instanceof Error ? e.message : "Unknown error",
        action: { label: "System Logs", onClick: () => { window.location.href = "/admin/logs"; } },
      });
    } finally {
      setBusyId(null);
    }
  }

  async function remove(row: WorkflowRow) {
    try {
      await apiJson(`/api/admin/workflows/${row.id}`, { method: "DELETE" });
      toast.success(`Deleted workflow: ${row.name}`);
      setDeleteRow(null);
      await load();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Delete failed");
    }
  }

  const editingRow = editing && editing !== "new" ? editing : null;

  return (
    <div className="flex flex-col gap-4">
      <PageGuide
        storageKey="workflows"
        step={3}
        pipelineSteps={["Research Sources", "Copilots", "Workflows", "Approval Center", "Published content"]}
        intro="Workflows chain copilots into pipelines that run on a schedule or on demand — this is where automation actually gets scheduled."
        entries={[
          { q: "What does this page do?", a: "A workflow is an ordered list of copilots that run one after another. If a workflow is Active and its trigger is Schedule, the platform runs it automatically at the interval you set. Manual workflows only run when you press Run." },
          { q: "What does Run do?", a: "It executes the full chain immediately. Each step is journalled — expand the row to see the last 5 runs with their status, duration and any errors. Output still goes to the Approval Center, never straight to the public site." },
          { q: "What does Require approval change?", a: "Required routes everything the workflow produces to the Approval Center for review. Direct applies the same review as the individual copilots' own behaviour — in both cases AI output is reviewed before it is published." },
          { q: "Status switch on each row?", a: "Toggles the whole workflow between Active (scheduler picks it up) and Paused (skipped until re-enabled). Pausing affects only this workflow, not its copilots." },
          { q: "What happens when you save?", a: "The schedule is recalculated immediately: Active scheduled workflows get a fresh Next run time, and the new step order applies to the very next execution." },
        ]}
        next={{ text: "Everything workflows produce waits here for a human decision.", href: "/admin/approvals", label: "Open Approval Center" }}
      />

      <div className="flex items-center gap-2">
        <span className="text-xs text-muted-foreground">{items.length} workflows</span>
        <Button onClick={openNew} className="ml-auto h-9">
          <Plus className="h-4 w-4" /> New workflow
        </Button>
      </div>

      {items.length === 0 ? (
        <EmptyState
          icon={WorkflowIcon}
          title="No workflows configured"
          description="Workflows chain agents into research pipelines on a schedule or manual trigger."
          action={<Button onClick={openNew}><Plus className="h-4 w-4" /> New workflow</Button>}
        />
      ) : (
        <div className="overflow-x-auto rounded-lg border bg-card shadow-sm">
          <Table className="min-w-[960px]">
            <TableHeader>
              <TableRow className="hover:bg-transparent">
                <TableHead className="w-[26%]">Workflow</TableHead>
                <TableHead>Trigger</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>Approval</TableHead>
                <TableHead>Last run</TableHead>
                <TableHead>Next run</TableHead>
                <TableHead className="w-[150px] text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {items.map((row) => {
                const steps = parseList<{ agentKey: string }>(row.steps);
                return (
                  <TableRow key={row.id}>
                    <TableCell>
                      <div className="flex items-start gap-1">
                        <button
                          type="button"
                          onClick={() => setExpanded((cur) => (cur === row.id ? null : row.id))}
                          className="mt-0.5 rounded p-0.5 text-muted-foreground hover:bg-muted hover:text-foreground"
                          aria-label={expanded === row.id ? "Hide run history" : "Show run history"}
                          aria-expanded={expanded === row.id}
                        >
                          {expanded === row.id ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronRight className="h-3.5 w-3.5" />}
                        </button>
                        <div className="min-w-0">
                          <p className="max-w-[260px] truncate text-sm font-medium" title={row.name}>{row.name}</p>
                          <p className="max-w-[260px] truncate text-xs text-muted-foreground" title={row.description ?? ""}>
                            {row.description ?? "No description"}
                          </p>
                          <p className="mt-1 text-[11px] text-muted-foreground">
                            Steps: {steps.length > 0 ? steps.map((s) => s.agentKey).join(" -> ") : "none"}
                          </p>
                        </div>
                      </div>
                    </TableCell>
                    <TableCell>
                      <div className="flex flex-col gap-1">
                        <Badge variant="outline" className="w-fit gap-1">
                          {row.trigger === "SCHEDULE" ? <CalendarClock className="h-3 w-3" /> : <Hand className="h-3 w-3" />}
                          {labelize(row.trigger)}
                        </Badge>
                        {row.trigger === "SCHEDULE" && row.intervalMinutes && (
                          <span className="text-[11px] text-muted-foreground">{humanInterval(row.intervalMinutes)}</span>
                        )}
                      </div>
                    </TableCell>
                    <TableCell>
                      <div className="flex items-center gap-2">
                        <Switch
                          checked={row.status === "ACTIVE"}
                          disabled={busyId === row.id}
                          onCheckedChange={(v) => patch(row, { status: v ? "ACTIVE" : "PAUSED" }, v ? "Workflow activated" : "Workflow paused")}
                          aria-label={`Toggle ${row.name} active state`}
                        />
                        <span className={cn("text-xs font-medium", row.status === "ACTIVE" ? "text-emerald-700" : "text-muted-foreground")}>
                          {labelize(row.status)}
                        </span>
                      </div>
                    </TableCell>
                    <TableCell>
                      {row.requireApproval ? (
                        <Badge variant="outline" className="border-bronze-100 bg-bronze-50 text-bronze-dark">Required</Badge>
                      ) : (
                        <span className="text-xs text-muted-foreground">Direct</span>
                      )}
                    </TableCell>
                    <TableCell className="whitespace-nowrap text-xs text-muted-foreground">{row.lastRunAt ? timeAgo(row.lastRunAt) : "—"}</TableCell>
                    <TableCell className="whitespace-nowrap text-xs text-muted-foreground">{row.nextRunAt ? formatDateTime(row.nextRunAt) : "—"}</TableCell>
                    <TableCell>
                      <div className="flex items-center justify-end gap-1">
                        <Button variant="outline" size="sm" className="h-8" onClick={() => openEdit(row)}>
                          <Pencil className="h-3.5 w-3.5" /> Edit
                        </Button>
                        <Button variant="outline" size="sm" className="h-8 text-bronze-dark hover:bg-bronze-50" disabled={busyId === row.id} onClick={() => runNow(row)}>
                          <PlayCircle className="h-3.5 w-3.5" /> Run
                        </Button>
                        <Button variant="outline" size="icon" className="h-8 w-8 text-destructive" aria-label={`Delete ${row.name}`} onClick={() => setDeleteRow(row)}>
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      </div>
                    </TableCell>
                  </TableRow>
                );
              })}

              {/* Run history expandable rows */}
              {items.filter((r) => r.id === expanded).map((row) => (
                <TableRow key={`${row.id}-runs`} className="hover:bg-transparent">
                  <TableCell colSpan={7} className="bg-muted/40">
                    <div className="flex items-center gap-2 pb-2">
                      <History className="h-3.5 w-3.5 text-bronze" />
                      <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Recent runs (latest 5)</p>
                    </div>
                    {row.runs.length === 0 ? (
                      <p className="pb-1 text-sm text-muted-foreground">
                        No runs recorded yet. Scheduled executions appear here once the scheduler engine runs this workflow.
                      </p>
                    ) : (
                      <ul className="flex flex-col gap-1.5 pb-1">
                        {row.runs.map((r) => (
                          <li key={r.id} className="rounded-md border bg-card px-3 py-2">
                            <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                              <Badge variant="outline" className={RUN_BADGE[r.status]}>{labelize(r.status)}</Badge>
                              <span className="text-xs text-muted-foreground">{formatDateTime(r.startedAt)}</span>
                              <span className="text-xs text-muted-foreground">duration {humanDuration(r.durationMs)}</span>
                              <span className="text-xs text-muted-foreground">{r.itemsCreated} item{r.itemsCreated === 1 ? "" : "s"} created</span>
                              <Badge variant="outline" className="font-mono text-[10px]">{r.trigger}</Badge>
                            </div>
                            {r.summary && <p className="mt-1 max-w-[640px] truncate text-xs text-foreground/80" title={r.summary}>{r.summary}</p>}
                            {r.error && <p className="mt-1 text-xs text-destructive" title={r.error}>Error: {r.error}</p>}
                          </li>
                        ))}
                      </ul>
                    )}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}

      {/* Note card */}
      <Alert className="border-bronze-100 bg-bronze-50/60">
        <WorkflowIcon className="h-4 w-4 text-bronze-dark" />
        <AlertDescription className="text-sm text-bronze-dark">
          Scheduled workflows are executed server-side by the scheduler (instrumentation hook); manual runs are available from each row and from agent cards.
        </AlertDescription>
      </Alert>

      {/* Editor dialog */}
      <Dialog open={editing !== null} onOpenChange={(o) => { if (!o) setEditing(null); }}>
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
                <p className="text-xs text-muted-foreground">Runs {humanInterval(Number(form.intervalMinutes) || 0)}.</p>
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
                    {RETRY_OPTIONS.map((o) => (
                      <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>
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
                  {agentOptions.map((a) => {
                    const idx = selectedAgents.indexOf(a.key);
                    return (
                      <label key={a.key} className="flex items-center gap-2 rounded-md px-2 py-1.5 text-sm hover:bg-muted cursor-pointer">
                        <Checkbox
                          checked={idx >= 0}
                          onCheckedChange={(v) => toggleAgent(a.key, v)}
                          aria-label={`Include agent ${a.name}`}
                        />
                        <span className="min-w-0 flex-1 truncate">{a.name}</span>
                        {idx >= 0 && (
                          <Badge variant="outline" className="font-mono text-[10px]">#{idx + 1}</Badge>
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
                        onCheckedChange={(v) => toggleSource(name, v)}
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
            <Button variant="outline" onClick={() => setEditing(null)} disabled={saving}>Cancel</Button>
            <Button onClick={save} disabled={saving}>
              {saving && <Loader2 className="h-4 w-4 animate-spin" />}
              {editingRow ? "Save changes" : "Create workflow"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Delete dialog */}
      <AlertDialog open={deleteRow !== null} onOpenChange={(o) => { if (!o) setDeleteRow(null); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle className="font-serif">Delete this workflow?</AlertDialogTitle>
            <AlertDialogDescription>
              {deleteRow ? `"${deleteRow.name}" and its ${deleteRow.runs.length}+ run records will be permanently removed. This cannot be undone.` : ""}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction className="bg-destructive text-white hover:bg-destructive/90" onClick={() => deleteRow && remove(deleteRow)}>
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
