/**
 * [INPUT]: depends on workflow/source API responses, apiJson, toast and scheduler gate props
 * [OUTPUT]: WorkflowsManager shell with scheduler warning alert and workflow create/edit/run/delete actions
 * [POS]: client manager for /admin/workflows; shows the central scheduler gate reason above the table
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */
"use client";

/** Workflows manager shell: state, API actions and page layout for /admin/workflows. */
import { useState } from "react";
import { toast } from "sonner";
import { Plus, Workflow as WorkflowIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { EmptyState } from "@/components/shared/empty-state";
import { AI_PIPELINE_STEPS, PageGuide } from "@/components/shared/page-guide";
import { apiJson, errorMessage } from "@/lib/core/api-client";
import { parseList } from "@/lib/core/format";
import { WorkflowsTable } from "./workflows-table";
import { WorkflowFormDialog } from "./workflow-form-dialog";
import { EMPTY_FORM, formFromRow, toggleInList, type FormState, type WorkflowRow } from "./workflows-types";

export function WorkflowsManager({
  initialItems,
  agentOptions,
  sourceOptions,
  schedulerStatus,
  schedulerMessage,
}: {
  initialItems: WorkflowRow[];
  agentOptions: { key: string; name: string }[];
  sourceOptions: string[];
  schedulerStatus: string;
  schedulerMessage: string;
}) {
  const [items, setItems] = useState<WorkflowRow[]>(initialItems);
  const [editing, setEditing] = useState<"new" | WorkflowRow | null>(null);
  const [form, setForm] = useState<FormState>(EMPTY_FORM);
  const [selectedAgents, setSelectedAgents] = useState<string[]>([]);
  const [selectedSources, setSelectedSources] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [rowToDelete, setRowToDelete] = useState<WorkflowRow | null>(null);

  async function load() {
    try {
      const data = await apiJson<{ items: WorkflowRow[] }>("/api/admin/workflows?pageSize=100");
      setItems(data.items);
    } catch (e) {
      toast.error(errorMessage(e, "Failed to load workflows"));
    }
  }

  function openNew() {
    setForm({ ...EMPTY_FORM });
    setSelectedAgents([]);
    setSelectedSources([]);
    setEditing("new");
  }

  function openEdit(row: WorkflowRow) {
    setForm(formFromRow(row));
    setSelectedAgents(parseList<{ agentKey: string }>(row.steps).map((step) => step.agentKey));
    setSelectedSources(parseList<string>(row.sourceNames));
    setEditing(row);
  }

  function setField<K extends keyof FormState>(key: K, value: FormState[K]) {
    setForm((current) => ({ ...current, [key]: value }));
  }

  function toggleAgent(key: string, checked: boolean | "indeterminate") {
    setSelectedAgents((list) => toggleInList(list, key, checked !== false));
  }

  function toggleSource(name: string, checked: boolean | "indeterminate") {
    setSelectedSources((list) => toggleInList(list, name, checked !== false));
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
      toast.error(errorMessage(e, "Save failed"));
    } finally {
      setSaving(false);
    }
  }

  async function patchWorkflow(row: WorkflowRow, body: Record<string, unknown>, successMessage: string) {
    setBusyId(row.id);
    try {
      const data = await apiJson<{ item: WorkflowRow }>(`/api/admin/workflows/${row.id}`, {
        method: "PATCH",
        body: JSON.stringify(body),
      });
      setItems((list) => list.map((workflow) => (workflow.id === row.id ? { ...workflow, ...data.item } : workflow)));
      toast.success(successMessage);
    } catch (e) {
      toast.error(errorMessage(e, "Update failed"));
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
      } else if (run.status === "CANCELLED") {
        toast.info(`${row.name} was cancelled`, { description: run.summary });
      } else {
        toast.success(`${row.name} finished`, { description: run.summary });
      }
      await load();
    } catch (e) {
      // Surface the REAL backend error instead of a fake "in progress" message.
      toast.error(`${row.name} run failed`, {
        description: errorMessage(e, "Unknown error"),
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
      setRowToDelete(null);
      await load();
    } catch (e) {
      toast.error(errorMessage(e, "Delete failed"));
    }
  }

  const editingRow = editing && editing !== "new" ? editing : null;

  const schedulerWarning = schedulerStatus !== "ok";

  return (
    <div className="flex flex-col gap-4">
      {schedulerWarning && (
        <Alert variant={schedulerStatus === "disabled" ? "default" : "destructive"}>
          <AlertDescription className="text-sm">
            <strong>Scheduler: {schedulerStatus === "disabled" ? "OFF" : schedulerStatus === "unknown" ? "unknown" : schedulerStatus}.</strong>{" "}
            {schedulerMessage} Manual Run still works when the AI provider is ready.
          </AlertDescription>
        </Alert>
      )}
      <PageGuide
        storageKey="workflows"
        step={3}
        pipelineSteps={AI_PIPELINE_STEPS}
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
        <WorkflowsTable
          items={items}
          expandedId={expandedId}
          setExpandedId={setExpandedId}
          busyId={busyId}
          onPatch={patchWorkflow}
          onEdit={openEdit}
          onRun={runNow}
          onDelete={setRowToDelete}
        />
      )}

      {/* Note card */}
      <Alert className="border-bronze-100 bg-bronze-50/60">
        <WorkflowIcon className="h-4 w-4 text-bronze-dark" />
        <AlertDescription className="text-sm text-bronze-dark">
          Workflows run on their schedule (executed server-side by the scheduler) or immediately with the Run button on this page. To run a single copilot on its own, use Run now in Admin → Copilots.
        </AlertDescription>
      </Alert>

      {/* Editor dialog */}
      <WorkflowFormDialog
        open={editing !== null}
        onClose={() => setEditing(null)}
        editingRow={editingRow}
        form={form}
        setField={setField}
        agentOptions={agentOptions}
        sourceOptions={sourceOptions}
        selectedAgents={selectedAgents}
        selectedSources={selectedSources}
        toggleAgent={toggleAgent}
        toggleSource={toggleSource}
        saving={saving}
        onSave={save}
      />

      {/* Delete dialog */}
      <ConfirmDialog
        open={rowToDelete !== null}
        onOpenChange={(open) => { if (!open) setRowToDelete(null); }}
        title="Delete this workflow?"
        titleClassName="font-serif"
        description={
          rowToDelete
            ? `"${rowToDelete.name}" and its ${rowToDelete._count.runs} run record${rowToDelete._count.runs === 1 ? "" : "s"} will be permanently removed. This cannot be undone.`
            : ""
        }
        onConfirm={() => rowToDelete && remove(rowToDelete)}
      />
    </div>
  );
}
