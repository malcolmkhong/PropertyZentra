"use client";

/**
 * [INPUT]: depends on /api/admin/ai/custom-providers, /api/admin/ai/models (providerId) and /api/admin/ai/test
 * [OUTPUT]: exports CustomProvidersManager — create, edit, delete, enable, fetch models and test dynamic AI providers
 * [POS]: admin UI for dynamic custom providers; keeps provider credentials masked and routes all work through admin APIs
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */
import { useCallback, useEffect, useState } from "react";
import { Loader2, Pencil, Plus, PlugZap, RefreshCw, Trash2, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { ApiError, apiJson, errorMessage } from "@/lib/core/api-client";

type ApiType = "openai_compatible" | "anthropic_compatible";

type CustomProviderView = {
  id: string;
  providerId: string;
  providerKey: string;
  displayName: string;
  apiType: ApiType;
  gatewayProviderPath: string;
  discoveryEndpoint: string | null;
  pricingEndpoint: string | null;
  isEnabled: boolean;
  hasApiKey: boolean;
  apiKeyMasked: string;
  syncStatus: string;
  lastSyncAt: string | null;
  lastSyncError: string | null;
  baseUrl: string;
  selectedModel: string;
  modelsCache: { syncedAt: string | null; source: "api" | "static" | null; models: { id: string }[] };
  connection: { status: string; checkedAt: string | null; message: string | null };
};

type FormState = {
  displayName: string;
  providerKey: string;
  apiType: ApiType;
  baseUrl: string;
  gatewayProviderPath: string;
  discoveryEndpoint: string;
  pricingEndpoint: string;
  apiKey: string;
  isEnabled: boolean;
};

const EMPTY_FORM: FormState = {
  displayName: "",
  providerKey: "",
  apiType: "openai_compatible",
  baseUrl: "",
  gatewayProviderPath: "",
  discoveryEndpoint: "",
  pricingEndpoint: "",
  apiKey: "",
  isEnabled: true,
};

function formFrom(view: CustomProviderView): FormState {
  return {
    displayName: view.displayName,
    providerKey: view.providerKey,
    apiType: view.apiType,
    baseUrl: view.baseUrl,
    gatewayProviderPath: view.gatewayProviderPath,
    discoveryEndpoint: view.discoveryEndpoint ?? "",
    pricingEndpoint: view.pricingEndpoint ?? "",
    apiKey: "",
    isEnabled: view.isEnabled,
  };
}

export function CustomProvidersManager() {
  const [providers, setProviders] = useState<CustomProviderView[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | "new" | null>(null);
  const [form, setForm] = useState<FormState>(EMPTY_FORM);
  const [saving, setSaving] = useState(false);
  const [busyId, setBusyId] = useState("");

  const load = useCallback(async () => {
    try {
      const data = await apiJson<{ providers: CustomProviderView[] }>("/api/admin/ai/custom-providers");
      setProviders(data.providers ?? []);
      setError(null);
    } catch (e) {
      setError(errorMessage(e, "Could not load custom providers"));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  function startCreate() {
    setEditingId("new");
    setForm(EMPTY_FORM);
  }

  function startEdit(view: CustomProviderView) {
    setEditingId(view.id);
    setForm(formFrom(view));
  }

  function closeForm() {
    setEditingId(null);
    setForm(EMPTY_FORM);
  }

  async function save() {
    setSaving(true);
    try {
      const payload: Record<string, unknown> = {
        displayName: form.displayName,
        apiType: form.apiType,
        baseUrl: form.baseUrl,
        gatewayProviderPath: form.gatewayProviderPath,
        discoveryEndpoint: form.discoveryEndpoint,
        pricingEndpoint: form.pricingEndpoint,
        isEnabled: form.isEnabled,
      };
      if (editingId === "new") payload.providerKey = form.providerKey;
      if (form.apiKey.trim()) payload.apiKey = form.apiKey.trim();
      if (editingId === "new") {
        await apiJson("/api/admin/ai/custom-providers", { method: "POST", body: JSON.stringify(payload) });
        toast.success("Custom provider created");
      } else if (editingId) {
        await apiJson(`/api/admin/ai/custom-providers/${editingId}`, { method: "PATCH", body: JSON.stringify(payload) });
        toast.success("Custom provider updated");
      }
      closeForm();
      await load();
    } catch (e) {
      toast.error(errorMessage(e, "Could not save custom provider"));
    } finally {
      setSaving(false);
    }
  }

  async function remove(view: CustomProviderView) {
    setBusyId(view.id);
    try {
      await apiJson(`/api/admin/ai/custom-providers/${view.id}`, { method: "DELETE" });
      toast.success(`${view.displayName} deleted`);
      if (editingId === view.id) closeForm();
      await load();
    } catch (e) {
      toast.error(errorMessage(e, "Could not delete custom provider"));
    } finally {
      setBusyId("");
    }
  }

  async function removeKey(view: CustomProviderView) {
    setBusyId(view.id);
    try {
      await apiJson(`/api/admin/ai/custom-providers/${view.id}`, { method: "PATCH", body: JSON.stringify({ removeApiKey: true }) });
      toast.success(`API key removed from ${view.displayName}`);
      await load();
    } catch (e) {
      toast.error(errorMessage(e, "Could not remove API key"));
    } finally {
      setBusyId("");
    }
  }

  async function fetchModels(view: CustomProviderView) {
    setBusyId(view.id);
    try {
      const data = await apiJson<{ count: number; pages: number }>("/api/admin/ai/models", {
        method: "POST",
        body: JSON.stringify({ providerId: view.providerId }),
      });
      toast.success(`Fetched ${data.count} model(s) from ${view.displayName}`);
      await load();
    } catch (e) {
      const kind = e instanceof ApiError && e.kind ? ` (${e.kind})` : "";
      toast.error(`${errorMessage(e, "Model fetch failed")}${kind}`);
      await load();
    } finally {
      setBusyId("");
    }
  }

  async function testConnection(view: CustomProviderView) {
    setBusyId(view.id);
    try {
      const data = await apiJson<{ ok: boolean; providerLabel: string; latencyMs?: number; error?: string }>("/api/admin/ai/test", {
        method: "POST",
        body: JSON.stringify({ providerId: view.providerId }),
      });
      if (data.ok) toast.success(`${data.providerLabel} responded in ${data.latencyMs}ms`);
      else toast.error(data.error ?? "Connection test failed");
      await load();
    } catch (e) {
      toast.error(errorMessage(e, "Connection test failed"));
      await load();
    } finally {
      setBusyId("");
    }
  }

  return (
    <div className="grid gap-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="font-serif text-xl font-semibold">AI Providers</h1>
          <p className="mt-1 max-w-2xl text-sm text-muted-foreground">
            Dynamic OpenAI- or Anthropic-compatible providers. Credentials are encrypted at rest; each provider keeps its own
            base URL, model cache and connection status. The active platform provider is still chosen in Settings → AI provider.
          </p>
        </div>
        <Button onClick={startCreate} disabled={editingId !== null}>
          <Plus className="h-4 w-4" /> New custom provider
        </Button>
      </div>

      {error && <div className="rounded-md border border-destructive/40 bg-destructive/5 p-3 text-sm text-destructive">{error}</div>}

      {editingId !== null && (
        <form
          className="grid gap-4 rounded-lg border bg-card p-4 shadow-sm"
          onSubmit={(event) => { event.preventDefault(); void save(); }}
        >
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold">{editingId === "new" ? "New custom provider" : "Edit custom provider"}</h2>
            <Button type="button" variant="ghost" size="icon" onClick={closeForm} aria-label="Close form">
              <X className="h-4 w-4" />
            </Button>
          </div>

          <div className="grid gap-4 md:grid-cols-2">
            <div className="grid gap-1.5">
              <Label htmlFor="cp-name">Display name</Label>
              <Input id="cp-name" value={form.displayName} onChange={(e) => setForm({ ...form, displayName: e.target.value })} placeholder="e.g. Acme AI" required />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="cp-key">Provider key</Label>
              <Input
                id="cp-key"
                value={form.providerKey}
                onChange={(e) => setForm({ ...form, providerKey: e.target.value.toLowerCase() })}
                placeholder="e.g. acme"
                disabled={editingId !== "new"}
                pattern="[a-z][a-z0-9_-]{1,39}"
                className="font-mono text-xs"
                required
              />
              <p className="text-[11px] text-muted-foreground">Becomes provider id <code>custom_{form.providerKey || "<key>"}</code>. Immutable after creation.</p>
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="cp-api-type">Wire protocol</Label>
              <Select value={form.apiType} onValueChange={(value) => setForm({ ...form, apiType: value as ApiType })}>
                <SelectTrigger id="cp-api-type" className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="openai_compatible">OpenAI chat completions</SelectItem>
                  <SelectItem value="anthropic_compatible">Anthropic messages</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="cp-base-url">Base URL <span className="text-destructive">*</span></Label>
              <Input id="cp-base-url" value={form.baseUrl} onChange={(e) => setForm({ ...form, baseUrl: e.target.value })} placeholder="https://api.example.com/v1" className="font-mono text-xs" required />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="cp-api-key">API key</Label>
              <Input
                id="cp-api-key"
                type="password"
                value={form.apiKey}
                onChange={(e) => setForm({ ...form, apiKey: e.target.value })}
                placeholder={editingId === "new" ? "Optional for no-auth endpoints" : "Leave blank to keep the saved key"}
                className="font-mono text-xs"
                autoComplete="off"
              />
              {editingId !== "new" && (
                <p className="text-[11px] text-muted-foreground">Saved keys are encrypted and never returned; only the masked preview is shown.</p>
              )}
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="cp-gateway-path">Gateway provider path</Label>
              <Input id="cp-gateway-path" value={form.gatewayProviderPath} onChange={(e) => setForm({ ...form, gatewayProviderPath: e.target.value })} placeholder="e.g. acme or providers/acme" className="font-mono text-xs" />
              <p className="text-[11px] text-muted-foreground">Optional provider prefix under the active AI Gateway (for example <code>acme</code>); the protocol chat path is appended. Direct mode ignores it.</p>
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="cp-discovery">Model discovery endpoint</Label>
              <Input id="cp-discovery" value={form.discoveryEndpoint} onChange={(e) => setForm({ ...form, discoveryEndpoint: e.target.value })} placeholder="/models or https://api.example.com/v1/models" className="font-mono text-xs" />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="cp-pricing">Pricing endpoint</Label>
              <Input id="cp-pricing" value={form.pricingEndpoint} onChange={(e) => setForm({ ...form, pricingEndpoint: e.target.value })} placeholder="Optional pricing endpoint" className="font-mono text-xs" />
            </div>
          </div>

          <div className="flex items-center justify-between gap-3">
            <Label htmlFor="cp-enabled" className="cursor-pointer text-sm">Enabled in assistant model choices</Label>
            <Switch id="cp-enabled" checked={form.isEnabled} onCheckedChange={(value) => setForm({ ...form, isEnabled: value })} />
          </div>

          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={closeForm}>Cancel</Button>
            <Button type="submit" disabled={saving}>
              {saving && <Loader2 className="h-4 w-4 animate-spin" />}
              {editingId === "new" ? "Create provider" : "Save changes"}
            </Button>
          </div>
        </form>
      )}

      {loading ? (
        <div className="flex items-center justify-center gap-2 py-10 text-sm text-muted-foreground">
          <Loader2 className="h-4 w-4 animate-spin" /> Loading custom providers…
        </div>
      ) : providers.length === 0 ? (
        <div className="rounded-lg border border-dashed p-8 text-center text-sm text-muted-foreground">
          No custom providers yet. Create one to connect an OpenAI- or Anthropic-compatible endpoint.
        </div>
      ) : (
        <div className="grid gap-3">
          {providers.map((view) => (
            <div key={view.id} className="grid gap-3 rounded-lg border bg-card p-4 shadow-sm">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="text-sm font-semibold">{view.displayName}</h2>
                    <code className="rounded bg-muted px-1.5 py-0.5 text-[11px]">{view.providerId}</code>
                    <span className="text-[11px] text-muted-foreground">{view.apiType === "anthropic_compatible" ? "Anthropic messages" : "OpenAI chat completions"}</span>
                    {!view.isEnabled && <span className="text-[11px] font-medium text-amber-700">disabled</span>}
                  </div>
                  <p className="mt-1 break-all font-mono text-[11px] text-muted-foreground">{view.baseUrl || "No base URL saved"}</p>
                  <p className="mt-1 text-xs">
                    Connection: <span className="font-medium">{view.connection.status}</span>
                    {view.connection.message ? ` — ${view.connection.message}` : ""}
                    {view.modelsCache.models.length > 0 ? ` · ${view.modelsCache.models.length} cached model(s)` : ""}
                    {view.selectedModel ? ` · selected ${view.selectedModel}` : " · no model selected"}
                  </p>
                  <p className="mt-1 text-[11px] text-muted-foreground">
                    API key: {view.hasApiKey ? view.apiKeyMasked || "saved (masked)" : "none"}
                    {" · "}sync: {view.syncStatus}{view.lastSyncError ? ` — ${view.lastSyncError}` : ""}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  <Button variant="outline" size="sm" onClick={() => void fetchModels(view)} disabled={busyId === view.id || !view.discoveryEndpoint}>
                    {busyId === view.id ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="h-3.5 w-3.5" />}
                    Fetch models
                  </Button>
                  <Button variant="outline" size="sm" onClick={() => void testConnection(view)} disabled={busyId === view.id}>
                    <PlugZap className="h-3.5 w-3.5" /> Test
                  </Button>
                  <Button variant="outline" size="sm" onClick={() => startEdit(view)} disabled={editingId !== null}>
                    <Pencil className="h-3.5 w-3.5" /> Edit
                  </Button>
                  {view.hasApiKey && (
                    <Button variant="ghost" size="sm" onClick={() => void removeKey(view)} disabled={busyId === view.id}>
                      Remove key
                    </Button>
                  )}
                  <ConfirmDialog
                    trigger={
                      <Button variant="ghost" size="sm" className="text-destructive hover:bg-destructive/5 hover:text-destructive" disabled={busyId === view.id}>
                        <Trash2 className="h-3.5 w-3.5" /> Delete
                      </Button>
                    }
                    title={<>Delete {view.displayName}?</>}
                    titleClassName="font-serif"
                    description="The provider, its encrypted key, cached models and connection status are removed. Assistants using its models must pick another provider."
                    confirmLabel="Delete provider"
                    onConfirm={() => remove(view)}
                  />
                </div>
              </div>
              {view.discoveryEndpoint && (
                <p className="text-[11px] text-muted-foreground">Discovery: <code>{view.discoveryEndpoint}</code>{view.gatewayProviderPath ? ` · Gateway path: ${view.gatewayProviderPath}` : ""}</p>
              )}
            </div>
          ))}
        </div>
      )}

      <p className="text-xs text-muted-foreground">
        Select a custom provider as the platform provider in Settings → AI provider, or pick its models in Admin → Assistants.
      </p>
    </div>
  );
}
