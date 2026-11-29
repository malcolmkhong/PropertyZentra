"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import {
  BadgeCheck,
  Check,
  ChevronRight,
  Coins,
  Eye,
  EyeOff,
  Gauge,
  KeyRound,
  Loader2,
  ListChecks,
  Network,
  RefreshCw,
  PlugZap,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import {
  AI_PROVIDER_PRESETS,
  DEFAULT_AI_PROVIDER,
  cacheForProvider,
  formatAiCost,
  getAiProvider,
  parseAiModelsCache,
  resolveAiBaseUrl,
} from "@/lib/ai-providers";
import { cn } from "@/lib/utils";

type UsagePayload = {
  totals: { requests: number; success: number; errors: number; promptTokens: number; completionTokens: number; costUsd: number; pricedRequests: number };
  recent: {
    id: string; providerLabel: string; model: string; operation: string; status: string;
    totalTokens: number | null; tokensEstimated: boolean; costUsd: number | null; pricingKnown: boolean;
    durationMs: number | null; errorMessage: string | null; createdAt: string;
  }[];
};

type TestResult =
  | { ok: true; providerLabel: string; model: string; text: string; latencyMs: number; promptTokens: number; completionTokens: number; tokensEstimated: boolean; costUsd: number | null; pricingKnown: boolean }
  | { ok: false; error: string };

async function apiJson<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, { headers: { "Content-Type": "application/json" }, ...init });
  const data = (await res.json().catch(() => ({}))) as { error?: string } & T;
  if (!res.ok) throw new Error(data.error || `Request failed (${res.status})`);
  return data;
}

function CapabilityChip({ icon, label, value, ok, note }: { icon: React.ReactNode; label: string; value: string; ok: boolean | null; note?: string }) {
  const chip = (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-medium",
        ok === true && "border-emerald-200 bg-emerald-50 text-emerald-800",
        ok === false && "border-muted bg-muted/40 text-muted-foreground",
        ok === null && "border-border bg-card text-foreground",
      )}
    >
      {icon}
      <span className="text-muted-foreground">{label}:</span> {value}
    </span>
  );
  return note ? (
    <Tooltip>
      <TooltipTrigger asChild>{chip}</TooltipTrigger>
      <TooltipContent className="max-w-72 text-xs">{note}</TooltipContent>
    </Tooltip>
  ) : (
    chip
  );
}

export function AiProviderSection({
  values,
  setValue,
  syncValue,
  dirty,
}: {
  values: Record<string, string>;
  setValue: (key: string, v: string) => void;
  /** update a value WITHOUT marking the section dirty (used for server-persisted sync results) */
  syncValue: (key: string, v: string) => void;
  /** true while the AI section has unsaved edits — tests always run against the SAVED config */
  dirty: boolean;
}) {
  const preset = getAiProvider(values.aiProvider) ?? getAiProvider(DEFAULT_AI_PROVIDER)!;
  const apiKey = values.aiApiKey ?? "";
  const baseUrl = (values.aiBaseUrl ?? "").trim();
  const model = (values.aiModel ?? "").trim();
  const network = values.aiNetworkAccess === "true";
  const cache = useMemo(
    () => cacheForProvider(parseAiModelsCache(values.aiModelsCache), preset.id),
    [values.aiModelsCache, preset.id],
  );

  const [showKey, setShowKey] = useState(false);
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<TestResult | null>(null);
  const [syncing, setSyncing] = useState(false);
  const [usage, setUsage] = useState<UsagePayload | null>(null);

  const effectiveBaseUrl = resolveAiBaseUrl(preset, baseUrl);
  const missingKey = preset.requiresApiKey && apiKey.trim() === "";
  const missingBaseUrl = preset.requiresBaseUrl && !effectiveBaseUrl;

  // Models shown for picking: synced cache wins, otherwise registry known models
  const modelOptions = cache.models.length > 0 ? cache.models : preset.knownModels;
  const resolvedModel = model || preset.knownModels[0]?.id || "";

  const loadUsage = useCallback(async () => {
    try {
      const data = await apiJson<UsagePayload>("/api/admin/ai/usage");
      setUsage(data);
    } catch {
      setUsage(null);
    }
  }, []);

  useEffect(() => {
    void loadUsage();
  }, [loadUsage]);

  // reset the connection-test banner whenever the selected preset changes
  useEffect(() => {
    setTestResult(null);
  }, [preset.id]);

  async function syncModels() {
    setSyncing(true);
    try {
      const data = await apiJson<{ ok: true; count: number; syncedAt: string; source: string; models: { id: string; label?: string; promptPrice?: number; completionPrice?: number }[] }>("/api/admin/ai/models", { method: "POST" });
      syncValue("aiModelsCache", JSON.stringify({ syncedAt: data.syncedAt, source: data.source, providerId: preset.id, models: data.models }));
      toast.success(`Synced ${data.count} models from ${preset.vendor} (${data.source} list)`);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Model sync failed");
    } finally {
      setSyncing(false);
    }
  }

  async function runTest() {
    setTesting(true);
    setTestResult(null);
    try {
      const data = await apiJson<TestResult & { ok: boolean }>("/api/admin/ai/test", { method: "POST" });
      setTestResult(data);
      if (data.ok) {
        toast.success(`${data.providerLabel} responded in ${data.latencyMs}ms`);
      } else {
        toast.error("Connection test failed — see details below");
      }
      void loadUsage();
    } catch (e) {
      setTestResult({ ok: false, error: e instanceof Error ? e.message : "Test failed" });
    } finally {
      setTesting(false);
    }
  }

  return (
    <div className="grid gap-5">
      {/* Provider selection */}
      <div className="grid gap-1.5">
        <Label htmlFor="set-aiProvider">Provider</Label>
        <Select value={preset.id} onValueChange={(v) => setValue("aiProvider", v)}>
          <SelectTrigger id="set-aiProvider" className="w-full md:w-96">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {AI_PROVIDER_PRESETS.map((p) => (
              <SelectItem key={p.id} value={p.id}>
                <span className="flex items-center gap-2">
                  <span className="flex items-center gap-0.5" aria-hidden>
                    {p.swatch.map((c, i) => (
                      <span key={i} className="h-2.5 w-2.5 rounded-full border border-black/10" style={{ backgroundColor: c }} />
                    ))}
                  </span>
                  <span className="font-medium">{p.vendor}</span>
                  <span className="text-muted-foreground">— {p.label}</span>
                  {p.isBuiltin && <span className="ml-1 rounded bg-primary/10 px-1.5 py-0.5 text-[10px] font-semibold text-primary">default</span>}
                </span>
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <p className="font-mono text-[11px] text-muted-foreground">aiProvider</p>
      </div>

      {/* Selected provider summary + capabilities */}
      <div className="rounded-lg border bg-muted/30 p-3">
        <div className="flex flex-wrap items-center gap-2">
          <p className="text-sm font-semibold">{preset.vendor} · {preset.label}</p>
          {preset.isBuiltin && <Badge variant="secondary" className="text-[10px]">zero config</Badge>}
        </div>
        <p className="mt-1 text-xs text-muted-foreground">{preset.description}</p>
        <div className="mt-2.5 flex flex-wrap gap-1.5">
          <CapabilityChip icon={<BadgeCheck className="h-3 w-3" />} label="Text generation" value="supported" ok />
          <CapabilityChip
            icon={<Network className="h-3 w-3" />}
            label="Network access"
            value={preset.capabilities.network ? "supported" : "not supported"}
            ok={preset.capabilities.network}
            note={preset.capabilities.networkNote}
          />
          <CapabilityChip icon={<Gauge className="h-3 w-3" />} label="Usage & token tracking" value="every call" ok />
          <CapabilityChip
            icon={<Coins className="h-3 w-3" />}
            label="Cost tracking"
            value={preset.capabilities.cost === "static" ? "registry pricing" : preset.capabilities.cost === "synced" ? "synced pricing" : "no pricing data"}
            ok={preset.capabilities.cost === "unknown" ? false : null}
            note={preset.capabilities.cost === "unknown" ? "No pricing data for this provider — cost is recorded as unknown rather than guessed." : undefined}
          />
          <CapabilityChip
            icon={<ListChecks className="h-3 w-3" />}
            label="Model discovery"
            value={preset.discovery === "api" ? "live from API" : preset.discovery === "static" ? "registry list" : "manual entry"}
            ok={preset.discovery === "none" ? false : null}
          />
        </div>
        {(missingKey || missingBaseUrl) && (
          <p className="mt-2.5 flex items-center gap-1.5 text-[11px] font-medium text-destructive">
            <X className="h-3 w-3" />
            Missing: {[missingBaseUrl ? "base URL" : null, missingKey ? "API key" : null].filter(Boolean).join(", ")} — requests will fail until saved below.
          </p>
        )}
      </div>

      {/* API key */}
      {preset.requiresApiKey && (
        <div className="grid gap-1.5">
          <Label htmlFor="set-aiApiKey">API key</Label>
          <div className="flex gap-2">
            <Input
              id="set-aiApiKey"
              type={showKey ? "text" : "password"}
              value={apiKey}
              onChange={(e) => setValue("aiApiKey", e.target.value)}
              placeholder={preset.keyHint ?? "Paste your API key"}
              className="font-mono text-xs"
              autoComplete="off"
            />
            <Button type="button" variant="outline" size="icon" onClick={() => setShowKey((s) => !s)} aria-label={showKey ? "Hide API key" : "Show API key"}>
              {showKey ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
            </Button>
          </div>
          <p className="font-mono text-[11px] text-muted-foreground">
            aiApiKey — stored in the platform database{" "}
            {preset.keySignupUrl && (
              <>
                · <a href={preset.keySignupUrl} target="_blank" rel="noreferrer" className="underline">get a key</a>
              </>
            )}
          </p>
        </div>
      )}
      {!preset.requiresApiKey && !preset.isBuiltin && (
        <div className="grid gap-1.5">
          <Label htmlFor="set-aiApiKey">API key</Label>
          <Input
            id="set-aiApiKey"
            type="password"
            value={apiKey}
            onChange={(e) => setValue("aiApiKey", e.target.value)}
            placeholder={preset.keyHint ?? "Optional — leave empty for unauthenticated servers"}
            className="font-mono text-xs"
            autoComplete="off"
          />
          <p className="font-mono text-[11px] text-muted-foreground">aiApiKey</p>
        </div>
      )}

      {/* Base URL */}
      {!preset.isBuiltin && (
        <div className="grid gap-1.5">
          <Label htmlFor="set-aiBaseUrl">
            Base URL {preset.requiresBaseUrl && <span className="text-destructive">*</span>}
          </Label>
          <Input
            id="set-aiBaseUrl"
            value={baseUrl}
            onChange={(e) => setValue("aiBaseUrl", e.target.value)}
            placeholder={preset.defaultBaseUrl ?? "https://your-endpoint.example.com/v1"}
            className="font-mono text-xs"
          />
          <p className="font-mono text-[11px] text-muted-foreground">
            aiBaseUrl{preset.defaultBaseUrl ? ` — defaults to ${preset.defaultBaseUrl}` : " — required for this provider"}
          </p>
        </div>
      )}

      {/* Wire protocol for custom providers */}
      {preset.id === "custom" && (
        <div className="grid gap-1.5">
          <Label htmlFor="set-aiCustomFlavor">API protocol</Label>
          <Select value={values.aiCustomFlavor === "anthropic" ? "anthropic" : "openai"} onValueChange={(v) => setValue("aiCustomFlavor", v)}>
            <SelectTrigger id="set-aiCustomFlavor" className="w-full md:w-64">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="openai">OpenAI chat-completions protocol</SelectItem>
              <SelectItem value="anthropic">Anthropic messages protocol</SelectItem>
            </SelectContent>
          </Select>
          <p className="font-mono text-[11px] text-muted-foreground">aiCustomFlavor — determines auth headers and request/response shape</p>
        </div>
      )}

      {/* Model selection + discovery */}
      <div className="grid gap-2">
        <div className="grid gap-1.5">
          <Label htmlFor="set-aiModel">Model</Label>
          <Input
            id="set-aiModel"
            value={model}
            onChange={(e) => setValue("aiModel", e.target.value)}
            placeholder={preset.knownModels[0]?.id ?? "e.g. gpt-4o-mini"}
            className="font-mono text-xs"
          />
          <p className="font-mono text-[11px] text-muted-foreground">
            aiModel{model === "" && resolvedModel ? ` — currently defaulting to ${resolvedModel}` : ""}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {preset.discovery !== "none" ? (
            <Tooltip>
              <TooltipTrigger asChild>
                <span tabIndex={0}>
                  <Button type="button" variant="outline" size="sm" onClick={syncModels} disabled={syncing || dirty}>
                    {syncing ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="h-3.5 w-3.5" />}
                    {preset.discovery === "static" ? "Refresh model list" : "Fetch & sync models"}
                  </Button>
                </span>
              </TooltipTrigger>
              {dirty && <TooltipContent>Save changes first — model sync runs against the saved configuration</TooltipContent>}
            </Tooltip>
          ) : (
            <span className="text-[11px] text-muted-foreground">Model listing not available for {preset.vendor} — enter the model id manually.</span>
          )}
          {cache.syncedAt && (
            <span className="text-[11px] text-muted-foreground">
              {cache.models.length} model(s) cached · {cache.source === "api" ? "synced from provider" : "registry"} · {new Date(cache.syncedAt).toLocaleString()}
            </span>
          )}
        </div>

        {modelOptions.length > 0 && (
          <div className="flex flex-wrap gap-1.5 rounded-lg border bg-muted/30 p-2.5 max-h-36 overflow-y-auto">
            {modelOptions.map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => setValue("aiModel", m.id)}
                title={typeof m.promptPrice === "number" ? `$${m.promptPrice}/M in · $${m.completionPrice}/M out` : m.label ?? m.id}
                className={cn(
                  "inline-flex max-w-full items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-mono transition-colors",
                  resolvedModel === m.id
                    ? "border-primary bg-primary text-primary-foreground"
                    : "border-border bg-card text-foreground hover:border-primary/50 hover:bg-primary/5",
                )}
              >
                {resolvedModel === m.id && <Check className="h-3 w-3" />}
                <span className="truncate">{m.id}</span>
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Network access */}
      {preset.capabilities.network && (
        <div className="flex items-start justify-between gap-3 rounded-lg border bg-muted/30 px-3 py-3">
          <div>
            <Label htmlFor="set-aiNetworkAccess" className="cursor-pointer text-sm">Network access</Label>
            <p className="mt-0.5 text-[11px] text-muted-foreground">{preset.capabilities.networkNote}</p>
          </div>
          <Switch id="set-aiNetworkAccess" checked={network} onCheckedChange={(v) => setValue("aiNetworkAccess", v ? "true" : "false")} />
        </div>
      )}

      {/* Test connection */}
      <div className="grid gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <Tooltip>
            <TooltipTrigger asChild>
              <span tabIndex={0}>
                <Button type="button" size="sm" onClick={runTest} disabled={testing || dirty}>
                  {testing ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <PlugZap className="h-3.5 w-3.5" />}
                  Test connection
                </Button>
              </span>
            </TooltipTrigger>
            {dirty && <TooltipContent>Save changes first — the test runs against the saved configuration</TooltipContent>}
          </Tooltip>
          <span className="text-[11px] text-muted-foreground">
            {dirty
              ? "Unsaved changes — save first, then test. Tests always run against the saved configuration."
              : "Sends one tiny real completion through the saved configuration — result, tokens and cost are logged."}
          </span>
        </div>
        {testResult && testResult.ok && (
          <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-900">
            <p className="font-semibold">Connected — {testResult.providerLabel} / {testResult.model}</p>
            <p className="mt-1">
              Reply: “{testResult.text}” · {testResult.latencyMs}ms · {testResult.promptTokens + testResult.completionTokens} tokens
              {testResult.tokensEstimated ? " (estimated)" : ""} · cost {formatAiCost(testResult.costUsd)}
              {!testResult.pricingKnown ? " (no pricing data for this model)" : ""}
            </p>
          </div>
        )}
        {testResult && !testResult.ok && (
          <div className="rounded-lg border border-destructive/40 bg-destructive/5 p-3 text-xs text-destructive">
            <p className="font-semibold">Test failed</p>
            <p className="mt-1 font-mono leading-relaxed">{testResult.error}</p>
            <p className="mt-1.5 text-[11px] opacity-80">
              The failed call was recorded in the usage ledger below — check the API key, base URL and model id.
            </p>
          </div>
        )}
      </div>

      {/* Usage snapshot */}
      <div className="grid gap-2">
        <div className="flex items-center justify-between">
          <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Usage ledger</p>
          <Button type="button" variant="ghost" size="sm" className="h-7 px-2 text-[11px]" onClick={() => void loadUsage()}>
            <RefreshCw className="h-3 w-3" /> Refresh
          </Button>
        </div>
        {usage ? (
          <>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              {[
                { label: "Requests", value: `${usage.totals.requests}`, sub: `${usage.totals.errors} error(s)` },
                { label: "Tokens in", value: usage.totals.promptTokens.toLocaleString(), sub: "prompt" },
                { label: "Tokens out", value: usage.totals.completionTokens.toLocaleString(), sub: "completion" },
                { label: "Cost", value: formatAiCost(usage.totals.pricedRequests > 0 ? usage.totals.costUsd : null), sub: `${usage.totals.pricedRequests}/${usage.totals.requests} priced` },
              ].map((s) => (
                <div key={s.label} className="rounded-lg border bg-card p-2.5">
                  <p className="text-[10px] font-medium uppercase tracking-wide text-muted-foreground">{s.label}</p>
                  <p className="mt-0.5 truncate text-sm font-semibold tabular-nums">{s.value}</p>
                  <p className="text-[10px] text-muted-foreground">{s.sub}</p>
                </div>
              ))}
            </div>
            <div className="overflow-hidden rounded-lg border">
              <div className="max-h-56 overflow-y-auto">
                <table className="w-full text-xs">
                  <thead className="sticky top-0 bg-muted/60 text-left text-[10px] uppercase tracking-wide text-muted-foreground">
                    <tr>
                      <th className="px-2.5 py-1.5 font-medium">When</th>
                      <th className="px-2.5 py-1.5 font-medium">Provider / model</th>
                      <th className="px-2.5 py-1.5 font-medium">Operation</th>
                      <th className="px-2.5 py-1.5 text-right font-medium">Tokens</th>
                      <th className="px-2.5 py-1.5 text-right font-medium">Cost</th>
                      <th className="px-2.5 py-1.5 text-right font-medium">Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {usage.recent.length === 0 && (
                      <tr><td colSpan={6} className="px-2.5 py-3 text-center text-muted-foreground">No AI calls recorded yet — run a test or an agent.</td></tr>
                    )}
                    {usage.recent.map((r) => (
                      <tr key={r.id} className="border-t align-top">
                        <td className="whitespace-nowrap px-2.5 py-1.5 text-muted-foreground">{new Date(r.createdAt).toLocaleTimeString()}</td>
                        <td className="px-2.5 py-1.5 font-mono text-[11px]">{r.providerLabel}<span className="block text-muted-foreground">{r.model}</span></td>
                        <td className="px-2.5 py-1.5 font-mono text-[11px] text-muted-foreground">{r.operation}</td>
                        <td className="whitespace-nowrap px-2.5 py-1.5 text-right tabular-nums">
                          {(r.totalTokens ?? 0).toLocaleString()}{r.tokensEstimated ? "~" : ""}
                        </td>
                        <td className="whitespace-nowrap px-2.5 py-1.5 text-right tabular-nums">{r.pricingKnown ? formatAiCost(r.costUsd) : "—"}</td>
                        <td className="px-2.5 py-1.5 text-right">
                          <span className={cn("rounded px-1.5 py-0.5 text-[10px] font-semibold", r.status === "SUCCESS" ? "bg-emerald-100 text-emerald-800" : "bg-destructive/10 text-destructive")}>
                            {r.status === "SUCCESS" ? <ChevronRight className="inline h-3 w-3" /> : null}{r.status}
                          </span>
                          {r.errorMessage && <span className="block max-w-40 truncate text-[10px] text-destructive" title={r.errorMessage}>{r.errorMessage}</span>}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </>
        ) : (
          <p className="text-xs text-muted-foreground">Loading usage data…</p>
        )}
        <p className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
          <KeyRound className="h-3 w-3" />
          Every completion through the central runtime is recorded here — including failed calls.
        </p>
      </div>
    </div>
  );
}
