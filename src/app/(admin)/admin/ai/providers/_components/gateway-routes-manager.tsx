"use client";

/**
 * [INPUT]: depends on /api/admin/ai/gateway-routes and /api/admin/ai/custom-providers
 * [OUTPUT]: exports GatewayRoutesManager — list, set and remove gateway-specific provider paths
 * [POS]: admin UI for AiGatewayRoute mappings; keeps gateway routing separate from provider configuration
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */
import { useCallback, useEffect, useState } from "react";
import { Loader2, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { apiJson, errorMessage } from "@/lib/core/api-client";

type RouteView = { id: string; gatewayId: string; providerId: string; providerPath: string; updatedAt: string };
type ProviderOption = { providerId: string; displayName: string };

export function GatewayRoutesManager() {
  const [routes, setRoutes] = useState<RouteView[]>([]);
  const [providers, setProviders] = useState<ProviderOption[]>([]);
  const [gatewayId, setGatewayId] = useState("cloudflare");
  const [providerId, setProviderId] = useState("");
  const [providerPath, setProviderPath] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [busyId, setBusyId] = useState("");

  const load = useCallback(async () => {
    try {
      const [routeData, providerData] = await Promise.all([
        apiJson<{ routes: RouteView[] }>("/api/admin/ai/gateway-routes"),
        apiJson<{ providers: { providerId: string; displayName: string }[] }>("/api/admin/ai/custom-providers"),
      ]);
      setRoutes(routeData.routes ?? []);
      setProviders(providerData.providers ?? []);
    } catch (e) {
      toast.error(errorMessage(e, "Could not load gateway routes"));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  async function save() {
    if (!providerId.trim()) {
      toast.error("Provider id is required");
      return;
    }
    setSaving(true);
    try {
      await apiJson("/api/admin/ai/gateway-routes", {
        method: "PUT",
        body: JSON.stringify({ gatewayId: gatewayId.trim() || "cloudflare", providerId: providerId.trim(), providerPath: providerPath.trim() }),
      });
      toast.success("Gateway route saved");
      setProviderId("");
      setProviderPath("");
      await load();
    } catch (e) {
      toast.error(errorMessage(e, "Could not save gateway route"));
    } finally {
      setSaving(false);
    }
  }

  async function remove(route: RouteView) {
    setBusyId(route.id);
    try {
      await apiJson("/api/admin/ai/gateway-routes", {
        method: "DELETE",
        body: JSON.stringify({ gatewayId: route.gatewayId, providerId: route.providerId }),
      });
      toast.success("Gateway route removed");
      await load();
    } catch (e) {
      toast.error(errorMessage(e, "Could not remove gateway route"));
    } finally {
      setBusyId("");
    }
  }

  return (
    <section className="grid gap-3 rounded-lg border bg-card p-4 shadow-sm">
      <div>
        <h2 className="font-serif text-lg font-semibold">Gateway routes</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Gateway-specific provider paths. A route belongs to one gateway and one provider; the gateway adapter appends the provider chat path.
        </p>
      </div>

      <form className="grid gap-3 md:grid-cols-[1fr_1.4fr_1.4fr_auto]" onSubmit={(event) => { event.preventDefault(); void save(); }}>
        <div className="grid gap-1.5">
          <Label htmlFor="gr-gateway">Gateway id</Label>
          <Input id="gr-gateway" value={gatewayId} onChange={(e) => setGatewayId(e.target.value.toLowerCase())} placeholder="cloudflare" className="font-mono text-xs" required />
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="gr-provider">Provider id</Label>
          <Input id="gr-provider" list="gr-provider-options" value={providerId} onChange={(e) => setProviderId(e.target.value)} placeholder="custom_minimax" className="font-mono text-xs" required />
          <datalist id="gr-provider-options">
            {providers.map((provider) => <option key={provider.providerId} value={provider.providerId}>{provider.displayName}</option>)}
          </datalist>
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="gr-path">Provider path</Label>
          <Input id="gr-path" value={providerPath} onChange={(e) => setProviderPath(e.target.value)} placeholder="custom-minimax/v1" className="font-mono text-xs" required />
        </div>
        <div className="flex items-end">
          <Button type="submit" disabled={saving}>
            {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />} Save route
          </Button>
        </div>
      </form>

      {loading ? (
        <p className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" /> Loading gateway routes…</p>
      ) : routes.length === 0 ? (
        <p className="text-sm text-muted-foreground">No gateway routes configured. Direct-mode providers do not need one.</p>
      ) : (
        <div className="grid gap-2">
          {routes.map((route) => (
            <div key={route.id} className="flex flex-wrap items-center justify-between gap-2 rounded-md border px-3 py-2 text-xs">
              <div className="flex flex-wrap items-center gap-2">
                <code className="rounded bg-muted px-1.5 py-0.5">{route.gatewayId}</code>
                <code className="rounded bg-muted px-1.5 py-0.5">{route.providerId}</code>
                <span className="text-muted-foreground">→</span>
                <code>{route.providerPath}</code>
              </div>
              <Button variant="ghost" size="sm" className="text-destructive hover:bg-destructive/5 hover:text-destructive" onClick={() => void remove(route)} disabled={busyId === route.id}>
                {busyId === route.id ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Trash2 className="h-3.5 w-3.5" />} Remove
              </Button>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
