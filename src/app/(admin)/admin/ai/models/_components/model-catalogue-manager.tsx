"use client";

/** Admin model catalogue manager: sync, search, compare, enable, assign, default. */
import { useCallback, useEffect, useMemo, useState } from "react";
import { RefreshCw } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import { apiJson, errorMessage } from "@/lib/core/api-client";

type ModelRow = {
  id: string;
  providerKey: string;
  modelId: string;
  displayName: string;
  capabilitiesJson: string;
  contextWindow: number | null;
  inputPricePerM: number | null;
  outputPricePerM: number | null;
  currency: string;
  pricingSource: string;
  pricingUpdatedAt: string | null;
  isAvailable: boolean;
  isEnabled: boolean;
  isDefaultFast: boolean;
  isDefaultStrong: boolean;
  assignedRoles: string | null;
  lastDiscoveredAt: string;
};

export function ModelCatalogueManager() {
  const [models, setModels] = useState<ModelRow[]>([]);
  const [query, setQuery] = useState("");
  const [syncing, setSyncing] = useState(false);
  const [savingId, setSavingId] = useState("");
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const data = await apiJson<{ models: ModelRow[] }>("/api/admin/ai/models");
      setModels(data.models ?? []);
      setError(null);
    } catch (e) {
      setError(errorMessage(e, "Could not load model catalogue"));
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return models;
    return models.filter((m) => `${m.displayName} ${m.modelId} ${m.providerKey}`.toLowerCase().includes(q));
  }, [models, query]);

  async function sync() {
    setSyncing(true);
    try {
      const result = await apiJson<{ synced: number; error?: string }>("/api/admin/ai/models", { method: "POST" });
      if (result.error) throw new Error(result.error);
      toast.success(`${result.synced} models synced`);
      await load();
    } catch (e) {
      toast.error(errorMessage(e, "Model sync failed"));
    } finally {
      setSyncing(false);
    }
  }

  async function save(model: ModelRow, patch: Partial<Pick<ModelRow, "isEnabled" | "isAvailable" | "isDefaultFast" | "isDefaultStrong" | "assignedRoles">>) {
    setSavingId(model.id);
    try {
      await apiJson("/api/admin/ai/models", { method: "PATCH", body: JSON.stringify({ id: model.id, ...patch }) });
      toast.success("Model settings saved");
      await load();
    } catch (e) {
      toast.error(errorMessage(e, "Could not save model settings"));
    } finally {
      setSavingId("");
    }
  }

  return (
    <div className="grid gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold">AI Model Management</h2>
          <p className="text-sm text-muted-foreground">Canonical runtime model catalogue: provider sync, pricing metadata, enablement, availability, defaults and role assignment.</p>
        </div>
        <Button onClick={() => void sync()} disabled={syncing}>
          <RefreshCw className={`mr-2 h-4 w-4 ${syncing ? "animate-spin" : ""}`} /> {syncing ? "Syncing…" : "Sync Cloudflare models"}
        </Button>
      </div>

      {error && <div className="rounded-md border border-destructive/40 bg-destructive/5 p-3 text-sm text-destructive">{error}</div>}

      <div className="flex flex-wrap gap-3 rounded-lg border bg-muted/20 p-3 text-xs">
        <Badge variant="secondary">Total: {models.length}</Badge>
        <Badge variant="secondary">Enabled: {models.filter((m) => m.isEnabled).length}</Badge>
        <Badge variant="secondary">Fast: {models.filter((m) => m.isDefaultFast).length}</Badge>
        <Badge variant="secondary">Strong: {models.filter((m) => m.isDefaultStrong).length}</Badge>
      </div>

      <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search model name, id or provider…" />

      <div className="overflow-x-auto rounded-lg border">
        <table className="w-full min-w-[980px] text-sm">
          <thead className="bg-muted/40 text-left text-xs uppercase tracking-wide text-muted-foreground">
            <tr>
              <th className="p-3">Model</th><th className="p-3">Provider</th><th className="p-3">Context</th>
              <th className="p-3">Input/M</th><th className="p-3">Output/M</th><th className="p-3">Source</th>
              <th className="p-3">Roles</th><th className="p-3">Enabled</th><th className="p-3">Available</th>
              <th className="p-3">Fast</th><th className="p-3">Strong</th>
            </tr>
          </thead>
          <tbody>
            {filtered.map((model) => (
              <tr key={model.id} className="border-t align-top">
                <td className="p-3">
                  <div className="font-medium">{model.displayName}</div>
                  <div className="font-mono text-[11px] text-muted-foreground">{model.modelId}</div>
                </td>
                <td className="p-3">{model.providerKey}</td>
                <td className="p-3">{model.contextWindow?.toLocaleString() ?? "—"}</td>
                <td className="p-3">{model.inputPricePerM == null ? <Badge variant="outline">Estimated</Badge> : `${model.inputPricePerM} ${model.currency}`}</td>
                <td className="p-3">{model.outputPricePerM == null ? <Badge variant="outline">Estimated</Badge> : `${model.outputPricePerM} ${model.currency}`}</td>
                <td className="p-3">{model.pricingSource}</td>
                <td className="p-3">
                  <Input
                    value={model.assignedRoles ?? ""}
                    onChange={(e) => setModels((current) => current.map((m) => m.id === model.id ? { ...m, assignedRoles: e.target.value } : m))}
                    onBlur={(e) => {
                      void save(model, { assignedRoles: e.target.value });
                    }}
                    disabled={savingId === model.id}
                    placeholder="All roles"
                    aria-label={`Roles for ${model.displayName}`}
                    className="min-w-[120px]"
                  />
                </td>
                <td className="p-3">
                  <Switch
                    checked={model.isEnabled}
                    disabled={savingId === model.id}
                    onCheckedChange={(checked) => void save(model, { isEnabled: checked })}
                    aria-label={`Enabled ${model.displayName}`}
                  />
                </td>
                <td className="p-3">
                  <Switch
                    checked={model.isAvailable}
                    disabled={savingId === model.id}
                    onCheckedChange={(checked) => void save(model, { isAvailable: checked })}
                    aria-label={`Available ${model.displayName}`}
                  />
                </td>
                <td className="p-3">
                  <Switch
                    checked={model.isDefaultFast}
                    disabled={savingId === model.id}
                    onCheckedChange={(checked) => void save(model, { isDefaultFast: checked })}
                    aria-label={`Default fast ${model.displayName}`}
                  />
                </td>
                <td className="p-3">
                  <Switch
                    checked={model.isDefaultStrong}
                    disabled={savingId === model.id}
                    onCheckedChange={(checked) => void save(model, { isDefaultStrong: checked })}
                    aria-label={`Default strong ${model.displayName}`}
                  />
                </td>
              </tr>
            ))}
            {filtered.length === 0 && <tr><td colSpan={11} className="p-6 text-center text-muted-foreground">No models synced yet.</td></tr>}
          </tbody>
        </table>
      </div>
    </div>
  );
}
