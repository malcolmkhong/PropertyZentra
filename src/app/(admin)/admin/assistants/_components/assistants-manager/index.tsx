"use client";

/**
 * Assistants manager for /admin/assistants: one card per chat assistant (Console, Agent, PropertyZentra)
 * and the editor. Reads GET /api/admin/assistants and saves one profile at a time through
 * PUT /api/admin/assistants/[key] (validated and audited on the server).
 */
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { toast } from "sonner";
import { ExternalLink, MessagesSquare, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { EmptyState } from "@/components/shared/empty-state";
import { apiJson, errorMessage } from "@/lib/core/api-client";
import type { AdminAssistantView, AdminAssistantsResponse, AssistantFieldError, AssistantKey, AssistantProfilePatch } from "@/lib/ai/assistants/types";
import { AssistantCard } from "./assistant-card";
import { AssistantConfigDialog } from "./assistant-config-dialog";
import { AI_PERMISSIONS_SETTINGS_HREF, AI_PROVIDER_SETTINGS_HREF } from "./assistants-types";

const ASSISTANTS_API = "/api/admin/assistants";

/** A save the server refused, with its field errors (400 `{ error, errors: [{ field, message }] }`). */
class ProfileSaveError extends Error {
  constructor(message: string, readonly fieldErrors: AssistantFieldError[]) {
    super(message);
  }
}

/** PUT one profile; a refusal keeps the server's field errors so the editor can show them on the fields (Q9). */
async function putProfile(key: AssistantKey, patch: AssistantProfilePatch): Promise<void> {
  const response = await fetch(`${ASSISTANTS_API}/${key.toLowerCase()}`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(patch),
  });
  if (response.ok) return;
  const data = (await response.json().catch(() => ({}))) as { error?: string; errors?: AssistantFieldError[] };
  throw new ProfileSaveError(data.error || `Save failed (${response.status})`, Array.isArray(data.errors) ? data.errors : []);
}

export function AssistantsManager() {
  const [data, setData] = useState<AdminAssistantsResponse | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [editingKey, setEditingKey] = useState<AssistantKey | null>(null);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [saveFieldErrors, setSaveFieldErrors] = useState<AssistantFieldError[]>([]);
  const [togglingKey, setTogglingKey] = useState<AssistantKey | null>(null);
  const [confirmOff, setConfirmOff] = useState<AdminAssistantView | null>(null);

  const load = useCallback(async () => {
    try {
      setData(await apiJson<AdminAssistantsResponse>(ASSISTANTS_API));
      setLoadError(null);
    } catch (error) {
      setLoadError(errorMessage(error, "Could not load the assistants"));
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  /** Saves one profile and reloads the page data (usage, tools and prices stay in sync with the server). */
  async function saveProfile(key: AssistantKey, patch: AssistantProfilePatch) {
    await putProfile(key, patch);
    await load();
  }

  async function saveEditor(patch: AssistantProfilePatch) {
    if (!editingKey) return;
    setSaving(true);
    setSaveError(null);
    setSaveFieldErrors([]);
    try {
      await saveProfile(editingKey, patch);
      toast.success(`${patch.name ?? "Assistant"} saved`, { description: "Used from the next message — change recorded in the audit log." });
      setEditingKey(null);
    } catch (error) {
      setSaveError(errorMessage(error, "Save failed"));
      if (error instanceof ProfileSaveError) setSaveFieldErrors(error.fieldErrors);
    } finally {
      setSaving(false);
    }
  }

  async function setEnabled(view: AdminAssistantView, enabled: boolean) {
    setTogglingKey(view.profile.key);
    try {
      await saveProfile(view.profile.key, { enabled });
      toast.success(enabled ? `${view.profile.name} is on` : `${view.profile.name} is off — its chat button is hidden`);
    } catch (error) {
      toast.error(errorMessage(error, "Could not change the assistant"));
    } finally {
      setTogglingKey(null);
      setConfirmOff(null);
    }
  }

  function onToggle(view: AdminAssistantView, enabled: boolean) {
    if (enabled) void setEnabled(view, true);
    else setConfirmOff(view);
  }

  const editing = data?.assistants.find((view) => view.profile.key === editingKey) ?? null;

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-col gap-1">
        <h2 className="font-serif text-xl font-semibold">Assistants</h2>
        <p className="max-w-3xl text-sm leading-relaxed text-muted-foreground">
          Three chat assistants share one engine; each has its own models, prices, tools and history. Models and keys come from{" "}
          <Link href={AI_PROVIDER_SETTINGS_HREF} className="inline-flex items-center gap-0.5 font-medium text-bronze-dark underline-offset-2 hover:underline">
            Settings → AI provider <ExternalLink className="h-3 w-3" aria-hidden />
          </Link>
          ; approval rules come from{" "}
          <Link href={AI_PERMISSIONS_SETTINGS_HREF} className="inline-flex items-center gap-0.5 font-medium text-bronze-dark underline-offset-2 hover:underline">
            Settings → AI permissions <ExternalLink className="h-3 w-3" aria-hidden />
          </Link>
          .
        </p>
      </div>

      {loadError && !data ? (
        <EmptyState
          icon={MessagesSquare}
          title="Assistants could not be loaded"
          description={loadError}
          action={<Button variant="outline" size="sm" onClick={() => void load()}><RefreshCw className="h-3.5 w-3.5" /> Try again</Button>}
        />
      ) : !data ? (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3" aria-busy="true" aria-label="Loading assistants">
          {[0, 1, 2].map((index) => <Skeleton key={index} className="h-72 rounded-lg" />)}
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          {data.assistants.map((view) => (
            <AssistantCard
              key={view.profile.key}
              view={view}
              choices={data.models}
              exemptRoles={data.exemptRoles ?? []}
              busy={togglingKey === view.profile.key}
              onToggle={onToggle}
              onConfigure={(selected) => { setSaveError(null); setSaveFieldErrors([]); setEditingKey(selected.profile.key); }}
            />
          ))}
        </div>
      )}

      {editing && data && (
        <AssistantConfigDialog
          key={editing.profile.key}
          view={editing}
          choices={data.models}
          exemptRoles={data.exemptRoles ?? []}
          saving={saving}
          saveError={saveError}
          saveFieldErrors={saveFieldErrors}
          onSave={(patch) => void saveEditor(patch)}
          onClose={() => setEditingKey(null)}
        />
      )}

      <ConfirmDialog
        open={confirmOff !== null}
        onOpenChange={(open) => { if (!open) setConfirmOff(null); }}
        title={`Turn off ${confirmOff?.profile.name ?? "this assistant"}?`}
        description="Its chat button disappears for everyone who uses it. Chat history is kept and comes back when you turn it on again."
        confirmLabel="Turn off"
        pending={togglingKey !== null}
        onConfirm={() => { if (confirmOff) void setEnabled(confirmOff, false); }}
      />
    </div>
  );
}
