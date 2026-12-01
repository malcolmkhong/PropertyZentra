"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import {
  BadgeCheck,
  Check,
  ChevronRight,
  Coins,
  EyeOff,
  Gauge,
  KeyRound,
  Loader2,
  ListChecks,
  Network,
  PlugZap,
  RefreshCw,
  RotateCcw,
  TriangleAlert,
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
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { SelectWithCustom, type SelectOption } from "@/components/shared/select-with-custom";
import {
  AI_PROVIDER_PRESETS,
  DEFAULT_AI_PROVIDER,
  formatAiCost,
  getAiProvider,
  isTextModel,
  summarizeCapabilities,
  type AiModelInfo,
  type ModelCapability,
} from "@/lib/ai-providers";
import { cn } from "@/lib/utils";
import { ProviderLogo } from "@/components/ai/provider-logo";

// ---------------------------------------------------------------------------
// Types & helpers
// ---------------------------------------------------------------------------

type ConnectionStatus = "not_connected" | "connected" | "invalid_key" | "error";

type ProviderState = {
  hasApiKey: boolean;
  apiKeyMasked: string;
  baseUrl: string;
  selectedModel: string;
  modelsCache: { syncedAt: string | null; source: "api" | "static" | null; models: AiModelInfo[] };
  connection: { status: ConnectionStatus; checkedAt: string | null; message: string | null };
};

type GlobalState = { aiProvider: string; aiNetworkAccess: string; aiCustomFlavor: string };

type FetchErrorKind = "auth" | "permission" | "rate_limit" | "network" | "server" | "request" | "config" | "empty";

class ApiError extends Error {
  kind?: FetchErrorKind;
  constructor(message: string, kind?: FetchErrorKind) {
    super(message);
    this.kind = kind;
  }
}

async function apiJson<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, { headers: { "Content-Type": "application/json" }, ...init });
  const data = (await res.json().catch(() => ({}))) as { error?: string; kind?: FetchErrorKind } & T;
  if (!res.ok) throw new ApiError(data.error || `Request failed (${res.status})`, data.kind);
  return data;
}

function emptyProvider(): ProviderState {
  return {
    hasApiKey: false,
    apiKeyMasked: "",
    baseUrl: "",
    selectedModel: "",
    modelsCache: { syncedAt: null, source: null, models: [] },
    connection: { status: "not_connected", checkedAt: null, message: null },
  };
}

const CONNECTION_META: Record<ConnectionStatus, { label: string; cls: string; dot: string }> = {
  connected: { label: "Connected", cls: "border-emerald-200 bg-emerald-50 text-emerald-800", dot: "bg-emerald-500" },
  invalid_key: { label: "Invalid API key", cls: "border-destructive/40 bg-destructive/5 text-destructive", dot: "bg-destructive" },
  error: { label: "Error", cls: "border-amber-300 bg-amber-50 text-amber-800", dot: "bg-amber-500" },
  not_connected: { label: "Not connected", cls: "border-border bg-muted/40 text-muted-foreground", dot: "bg-muted-foreground/40" },
};

const FETCH_ERROR_LABEL: Record<FetchErrorKind, string> = {
  auth: "Invalid API key",
  permission: "Permission denied",
  rate_limit: "Rate limited",
  network: "Network error",
  server: "Provider outage",
  request: "Request rejected",
  config: "Configuration incomplete",
  empty: "Empty model list",
};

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
  | { ok: false; providerLabel: string; error: string };

function modelHint(m: AiModelInfo): string | undefined {
  if (typeof m.promptPrice === "number" && typeof m.completionPrice === "number") {
    return `$${m.promptPrice}/M in · $${m.completionPrice}/M out`;
  }
  return undefined;
}

function CapabilityChip({ icon, label, value, ok, note }: { icon: React.ReactNode; label: string; value: string; ok: boolean | null; note?: string }) {
  const chip = (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[10px] font-medium",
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

// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------

export function AiProviderSection() {
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [providers, setProviders] = useState<Record<string, ProviderState>>({});
  const [global, setGlobal] = useState<GlobalState>({ aiProvider: DEFAULT_AI_PROVIDER, aiNetworkAccess: "false", aiCustomFlavor: "openai" });

  // auto-save state machine
  const [save, setSave] = useState<{ status: "idle" | "saving" | "saved" | "failed"; error?: string }>({ status: "idle" });

  // API key editing (Replace flow)
  const [keyMode, setKeyMode] = useState<"hidden" | "replace">("hidden");
  const [keyDraft, setKeyDraft] = useState("");
  const [removingKey, setRemovingKey] = useState(false);

  const [fetching, setFetching] = useState(false);
  const [fetchError, setFetchError] = useState<{ kind: FetchErrorKind; message: string } | null>(null);
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<TestResult | null>(null);
  const [usage, setUsage] = useState<UsagePayload | null>(null);
  const [ledgerOpen, setLedgerOpen] = useState(false);

  const preset = getAiProvider(global.aiProvider) ?? getAiProvider(DEFAULT_AI_PROVIDER)!;
  const entry = providers[preset.id] ?? emptyProvider();

  // --- auto-save queue: debounced, single-flight, keeps latest value per field,
  // retains unsaved changes on failure and offers a retry -------------------
  const pending = useRef(new Map<string, { kind: "global" | "provider"; field: string; value: string; providerId: string }>());
  const flushTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const savedTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const inflight = useRef(false);

  const flushSave = useCallback(async () => {
    if (inflight.current) return;
    inflight.current = true;
    try {
      while (pending.current.size > 0) {
        const batch = [...pending.current.entries()];
        pending.current.clear();
        try {
          const globalItems = batch.filter(([, it]) => it.kind === "global").map(([, it]) => ({ key: it.field, value: it.value }));
          if (globalItems.length > 0) {
            await apiJson("/api/admin/settings", { method: "PUT", body: JSON.stringify({ settings: globalItems }) });
          }
          const providerPatches = new Map<string, Record<string, string>>();
          for (const [, it] of batch) {
            if (it.kind !== "provider" || !it.providerId) continue;
            const patch = providerPatches.get(it.providerId) ?? {};
            patch[it.field] = it.value;
            providerPatches.set(it.providerId, patch);
          }
          for (const [pid, patch] of providerPatches) {
            const data = await apiJson<{ provider: ProviderState }>("/api/admin/ai/provider-config", {
              method: "PUT",
              body: JSON.stringify({ providerId: pid, patch }),
            });
            setProviders((prev) => ({ ...prev, [pid]: { ...(prev[pid] ?? emptyProvider()), ...data.provider } }));
            if ("apiKey" in patch) {
              setKeyMode("hidden");
              setKeyDraft("");
            }
          }
          setSave({ status: "saved" });
          if (savedTimer.current) clearTimeout(savedTimer.current);
          savedTimer.current = setTimeout(() => setSave({ status: "idle" }), 2500);
        } catch (e) {
          // retain unsaved changes — re-queue (never clobber a newer queued value)
          const message = e instanceof Error ? e.message : "Save failed";
          for (const [k, it] of batch) if (!pending.current.has(k)) pending.current.set(k, it);
          setSave({ status: "failed", error: message });
          break;
        }
      }
    } finally {
      inflight.current = false;
    }
    if (!inflight.current && pending.current.size > 0) void flushSave();
  }, []);

  const queueSave = useCallback((item: { kind: "global" | "provider"; field: string; value: string; providerId?: string }) => {
    const key = `${item.kind}:${item.field}`;
    pending.current.set(key, { kind: item.kind, field: item.field, value: item.value, providerId: item.providerId ?? "" });
    setSave({ status: "saving" });
    if (flushTimer.current) clearTimeout(flushTimer.current);
    flushTimer.current = setTimeout(() => void flushSave(), 800);
  }, [flushSave]);

  function retrySave() {
    setSave({ status: "saving" });
    void flushSave();
  }

  // --- initial load ---------------------------------------------------------
  const loadConfig = useCallback(async () => {
    try {
      const data = await apiJson<{ providers: Record<string, ProviderState>; global: GlobalState }>("/api/admin/ai/provider-config");
      setProviders(data.providers);
      setGlobal(data.global);
      setLoadError(null);
    } catch (e) {
      setLoadError(e instanceof Error ? e.message : "Failed to load provider configuration");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadConfig();
  }, [loadConfig]);

  const loadUsage = useCallback(async () => {
    try {
      setUsage(await apiJson<UsagePayload>("/api/admin/ai/usage"));
    } catch {
      setUsage(null);
    }
  }, []);

  useEffect(() => {
    void loadUsage();
  }, [loadUsage]);

  // reset per-provider editing state when switching providers
  useEffect(() => {
    setKeyMode("hidden");
    setKeyDraft("");
    setFetchError(null);
    setTestResult(null);
  }, [preset.id]);

  // --- actions --------------------------------------------------------------

  function switchProvider(id: string) {
    if (id === global.aiProvider) return;
    setGlobal((g) => ({ ...g, aiProvider: id }));
    queueSave({ kind: "global", field: "aiProvider", value: id });
  }

  async function fetchModels() {
    setFetching(true);
    setFetchError(null);
    try {
      const data = await apiJson<{
        ok: true; count: number; pages: number; models: AiModelInfo[]; provider: ProviderState;
      }>("/api/admin/ai/models", { method: "POST", body: JSON.stringify({ providerId: preset.id }) });
      setProviders((prev) => ({ ...prev, [preset.id]: data.provider }));
      toast.success(`Fetched ${data.count} model(s) from ${preset.vendor} (${data.pages} page${data.pages === 1 ? "" : "s"})`);
    } catch (e) {
      const message = e instanceof Error ? e.message : "Model fetch failed";
      const kind = e instanceof ApiError && e.kind ? e.kind : "request";
      setFetchError({ kind, message });
    } finally {
      setFetching(false);
      // the server records the connection outcome per provider — refresh the badge
      await loadConfig();
    }
  }

  async function removeApiKey() {
    setRemovingKey(true);
    try {
      const data = await apiJson<{ provider: ProviderState }>("/api/admin/ai/provider-config/remove-key", {
        method: "POST",
        body: JSON.stringify({ providerId: preset.id }),
      });
      setProviders((prev) => ({ ...prev, [preset.id]: data.provider }));
      setKeyMode("hidden");
      setKeyDraft("");
      toast.success(`${preset.vendor} API key removed`);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Failed to remove the key");
    } finally {
      setRemovingKey(false);
    }
  }

  async function runTest() {
    setTesting(true);
    setTestResult(null);
    try {
      const data = await apiJson<TestResult & { ok: boolean }>("/api/admin/ai/test", { method: "POST" });
      setTestResult(data);
      if (data.ok) toast.success(`${data.providerLabel} responded in ${data.latencyMs}ms`);
      else toast.error("Connection test failed — see details below");
      await loadConfig(); // refresh the connection badge recorded server-side
      void loadUsage();
    } catch (e) {
      setTestResult({ ok: false, providerLabel: preset.vendor, error: e instanceof Error ? e.message : "Test failed" });
    } finally {
      setTesting(false);
    }
  }

  // --- derived --------------------------------------------------------------

  const allModels = entry.modelsCache.models;
  const textModels = useMemo(() => allModels.filter(isTextModel), [allModels]);
  const hiddenCaps = useMemo(() => summarizeCapabilities(allModels), [allModels]);
  // Built-in provider: its single platform model IS the platform (no listing API exists)
  const fallbackModels = preset.isBuiltin ? preset.knownModels : textModels;
  const modelOptions: SelectOption[] = useMemo(
    () =>
      fallbackModels.map((m) => ({
        value: m.id,
        label: m.label ?? m.id,
        hint: modelHint(m),
      })),
    [fallbackModels],
  );

  const effectiveBaseUrl = preset.defaultBaseUrl
    ? (entry.baseUrl.trim() || preset.defaultBaseUrl)
    : entry.baseUrl.trim() || null;
  const missingKey = preset.requiresApiKey && !entry.hasApiKey && keyDraft.trim() === "";
  const missingBaseUrl = preset.requiresBaseUrl && !effectiveBaseUrl;

  // a saved model that the provider no longer offers — shown, never substituted
  const modelMissingFromList =
    entry.modelsCache.syncedAt !== null &&
    entry.selectedModel.trim() !== "" &&
    !allModels.some((m) => m.id === entry.selectedModel.trim());

  const supportsCustomBaseUrl = preset.requiresBaseUrl || preset.defaultBaseUrl !== null;
  const showKeySection = !preset.isBuiltin;
  const conn = CONNECTION_META[entry.connection.status];
  const network = global.aiNetworkAccess === "true";

  const hiddenCapsLabel = (Object.entries(hiddenCaps) as [ModelCapability, number][])
    .map(([c, n]) => `${n} ${c}`)
    .join(" · ");

  // --- render ---------------------------------------------------------------

  if (loading) {
    return (
      <div className="flex items-center justify-center gap-2 py-10 text-sm text-muted-foreground">
        <Loader2 className="h-4 w-4 animate-spin" /> Loading provider configuration…
      </div>
    );
  }
  if (loadError) {
    return (
      <div className="rounded-lg border border-destructive/40 bg-destructive/5 p-4 text-sm text-destructive">
        <p className="font-semibold">Could not load the provider configuration</p>
        <p className="mt-1 text-xs">{loadError}</p>
        <Button variant="outline" size="sm" className="mt-3" onClick={() => { setLoading(true); void loadConfig(); }}>
          <RotateCcw className="h-3.5 w-3.5" /> Retry
        </Button>
      </div>
    );
  }

  return (
    <div className="grid gap-5">
      {/* 1 — Provider selector */}
      <div className="grid gap-1.5">
        <Label htmlFor="set-aiProvider">Provider</Label>
        <Select value={preset.id} onValueChange={switchProvider}>
          <SelectTrigger id="set-aiProvider" className="w-full md:w-96">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {AI_PROVIDER_PRESETS.map((p) => {
              const st = providers[p.id];
              return (
                <SelectItem key={p.id} value={p.id}>
                  <span className="flex items-center gap-2">
                    <ProviderLogo id={p.id} size="sm" />
                    <span className="font-medium">{p.vendor}</span>
                    <span className="text-muted-foreground">— {p.label}</span>
                    {p.isBuiltin && <span className="ml-1 rounded bg-primary/10 px-1.5 py-0.5 text-[10px] font-semibold text-primary">default</span>}
                    {st?.connection.status === "connected" && <span className="ml-1 h-1.5 w-1.5 rounded-full bg-emerald-500" aria-label="connected" />}
                  </span>
                </SelectItem>
              );
            })}
          </SelectContent>
        </Select>
        <p className="text-[11px] text-muted-foreground">
          Switching providers shows that provider&apos;s own key, base URL and model list — nothing is shared between providers.
        </p>
      </div>

      {/* compact capability line */}
      <div className="flex flex-wrap items-center gap-1.5">
        <CapabilityChip icon={<BadgeCheck className="h-3 w-3" />} label="Text" value="supported" ok />
        <CapabilityChip
          icon={<Network className="h-3 w-3" />}
          label="Network"
          value={preset.capabilities.network ? "supported" : "not supported"}
          ok={preset.capabilities.network}
          note={preset.capabilities.networkNote}
        />
        <CapabilityChip icon={<ListChecks className="h-3 w-3" />} label="Model list" value={preset.discovery === "api" ? "live from provider API" : preset.discovery === "static" ? "platform fixed" : "manual entry"} ok={preset.discovery === "none" ? false : null} />
        <CapabilityChip
          icon={<Coins className="h-3 w-3" />}
          label="Cost tracking"
          value={preset.capabilities.cost === "synced" ? "live pricing" : preset.capabilities.cost === "static" ? "reference pricing" : "unknown"}
          ok={preset.capabilities.cost === "unknown" ? false : null}
          note={preset.capabilities.cost === "unknown" ? "No pricing data for this provider — usage is recorded without a cost estimate." : undefined}
        />
        <CapabilityChip icon={<Gauge className="h-3 w-3" />} label="Usage" value="every call logged" ok />
      </div>

      {/* 2 — API key */}
      {showKeySection && (
        <div className="grid gap-1.5">
          <Label htmlFor="set-aiApiKey">
            API key {preset.requiresApiKey ? <span className="text-destructive">*</span> : <span className="font-normal text-muted-foreground">(optional)</span>}
          </Label>
          {entry.hasApiKey && keyMode === "hidden" ? (
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-md border bg-muted/40 px-2.5 py-1.5 font-mono text-xs" aria-label="Saved API key (masked)">
                <KeyRound className="h-3.5 w-3.5 text-muted-foreground" />
                {entry.apiKeyMasked || "••••"}
                <span className="text-[10px] text-muted-foreground">saved — stored server-side only</span>
              </span>
              <Button type="button" variant="outline" size="sm" onClick={() => setKeyMode("replace")}>
                Replace
              </Button>
              <AlertDialog>
                <AlertDialogTrigger asChild>
                  <Button type="button" variant="ghost" size="sm" className="text-destructive hover:bg-destructive/5 hover:text-destructive" disabled={removingKey}>
                    {removingKey ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <X className="h-3.5 w-3.5" />} Remove
                  </Button>
                </AlertDialogTrigger>
                <AlertDialogContent>
                  <AlertDialogHeader>
                    <AlertDialogTitle className="font-serif">Remove the {preset.vendor} API key?</AlertDialogTitle>
                    <AlertDialogDescription>
                      The stored key is deleted from the platform database. The model list and selected model are kept, but the connection shows as not connected until you add and verify a new key.
                    </AlertDialogDescription>
                  </AlertDialogHeader>
                  <AlertDialogFooter>
                    <AlertDialogCancel>Cancel</AlertDialogCancel>
                    <AlertDialogAction onClick={() => void removeApiKey()} className="bg-destructive text-white hover:bg-destructive/90">
                      Remove key
                    </AlertDialogAction>
                  </AlertDialogFooter>
                </AlertDialogContent>
              </AlertDialog>
            </div>
          ) : (
            <div className="flex gap-2">
              <Input
                id="set-aiApiKey"
                type="password"
                value={keyDraft}
                onChange={(e) => {
                  setKeyDraft(e.target.value);
                  queueSave({ kind: "provider", field: "apiKey", value: e.target.value, providerId: preset.id });
                }}
                placeholder={preset.keyHint ?? (entry.hasApiKey ? "Paste a new key to replace the saved one" : "Paste your API key")}
                className="font-mono text-xs"
                autoComplete="off"
              />
              {keyMode === "replace" && (
                <Button type="button" variant="ghost" size="icon" onClick={() => { setKeyMode("hidden"); setKeyDraft(""); }} aria-label="Cancel key replacement">
                  <EyeOff className="h-4 w-4" />
                </Button>
              )}
            </div>
          )}
          <p className="text-[11px] text-muted-foreground">
            {preset.keySignupUrl && (
              <>
                <a href={preset.keySignupUrl} target="_blank" rel="noreferrer" className="underline">Get a {preset.vendor} key</a>
                {" · "}
              </>
            )}
            The key is saved to the server database automatically and never displayed again — only a masked preview like {entry.apiKeyMasked || "abcd…wxyz"}.
          </p>
        </div>
      )}

      {/* 3 — Base URL (only when the provider requires or supports one) */}
      {supportsCustomBaseUrl && (
        <div className="grid gap-1.5">
          <Label htmlFor="set-aiBaseUrl">
            Base URL {preset.requiresBaseUrl && <span className="text-destructive">*</span>}
          </Label>
          <Input
            id="set-aiBaseUrl"
            value={entry.baseUrl}
            onChange={(e) => {
              const v = e.target.value;
              setProviders((prev) => ({ ...prev, [preset.id]: { ...(prev[preset.id] ?? emptyProvider()), baseUrl: v } }));
              queueSave({ kind: "provider", field: "baseUrl", value: v, providerId: preset.id });
            }}
            placeholder={preset.defaultBaseUrl ?? "https://your-endpoint.example.com/v1"}
            className="font-mono text-xs"
          />
          <p className="text-[11px] text-muted-foreground">
            {preset.requiresBaseUrl
              ? "Required for this provider — point it at your own endpoint."
              : preset.id === "custom"
                ? "Your server's root API URL."
                : `Leave empty to use the official endpoint (${preset.defaultBaseUrl}).`}
          </p>
        </div>
      )}

      {/* wire protocol for the custom preset */}
      {preset.id === "custom" && (
        <div className="grid gap-1.5">
          <Label htmlFor="set-aiCustomFlavor">API protocol</Label>
          <Select value={global.aiCustomFlavor === "anthropic" ? "anthropic" : "openai"} onValueChange={(v) => { setGlobal((g) => ({ ...g, aiCustomFlavor: v })); queueSave({ kind: "global", field: "aiCustomFlavor", value: v }); }}>
            <SelectTrigger id="set-aiCustomFlavor" className="w-full md:w-64">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="openai">OpenAI chat-completions protocol</SelectItem>
              <SelectItem value="anthropic">Anthropic messages protocol</SelectItem>
            </SelectContent>
          </Select>
        </div>
      )}

      {/* 4 — Fetch models */}
      <div className="grid gap-1.5">
        <div className="flex flex-wrap items-center gap-2">
          {preset.discovery !== "none" ? (
            <Button type="button" variant="outline" size="sm" onClick={() => void fetchModels()} disabled={fetching}>
              {fetching ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="h-3.5 w-3.5" />}
              {allModels.length > 0 ? "Refresh model list" : "Fetch models"}
            </Button>
          ) : (
            <span className="text-[11px] text-muted-foreground">
              {preset.vendor} does not offer a model listing API — enter the model id below (their docs list current ids, e.g. MiniMax-M2).
            </span>
          )}
          {preset.discovery === "static" && (
            <span className="text-[11px] text-muted-foreground">Built-in provider — the model is fixed by the platform.</span>
          )}
          {entry.modelsCache.syncedAt && (
            <span className="text-[11px] text-muted-foreground">
              {allModels.length} model(s) · fetched {new Date(entry.modelsCache.syncedAt).toLocaleString()}
            </span>
          )}
          <Tooltip>
            <TooltipTrigger asChild>
              <span tabIndex={0}>
                <Button type="button" size="sm" variant="outline" className="ml-auto" onClick={() => void runTest()} disabled={testing || save.status === "saving"}>
                  {testing ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <PlugZap className="h-3.5 w-3.5" />}
                  Test connection
                </Button>
              </span>
            </TooltipTrigger>
            <TooltipContent className="max-w-64 text-xs">Sends one tiny real completion through the saved configuration and records the result.</TooltipContent>
          </Tooltip>
        </div>

        {(missingKey || missingBaseUrl) && (
          <p className="flex items-center gap-1.5 text-[11px] font-medium text-destructive">
            <X className="h-3 w-3" />
            Missing: {[missingBaseUrl ? "base URL" : null, missingKey ? "API key" : null].filter(Boolean).join(", ")} — fetch models after completing them.
          </p>
        )}

        {fetchError && (
          <div className="rounded-lg border border-destructive/40 bg-destructive/5 p-3 text-xs text-destructive">
            <p className="flex items-center gap-1.5 font-semibold">
              <TriangleAlert className="h-3.5 w-3.5" />
              {FETCH_ERROR_LABEL[fetchError.kind]}
            </p>
            <p className="mt-1 leading-relaxed">{fetchError.message}</p>
            <Button type="button" variant="outline" size="sm" className="mt-2 h-7" onClick={() => void fetchModels()} disabled={fetching}>
              <RefreshCw className="h-3 w-3" /> Try again
            </Button>
          </div>
        )}
      </div>

      {/* 5 — Model selector (populated from the fetched list) */}
      <div className="grid gap-1.5">
        <Label htmlFor="set-aiModel">Model</Label>
        <SelectWithCustom
          id="set-aiModel"
          ariaLabel="Model"
          value={entry.selectedModel}
          onChange={(v) => {
            setProviders((prev) => ({ ...prev, [preset.id]: { ...(prev[preset.id] ?? emptyProvider()), selectedModel: v } }));
            queueSave({ kind: "provider", field: "selectedModel", value: v, providerId: preset.id });
          }}
          options={modelOptions}
          customItemLabel="Type an exact model id…"
          customPlaceholder={preset.id === "minimax" ? "e.g. MiniMax-M2" : "e.g. gpt-4o-mini"}
          selectPlaceholder={
            entry.selectedModel
              ? entry.selectedModel
              : preset.isBuiltin
                ? `Platform default (${preset.knownModels[0]?.id ?? ""})`
                : "Select a model"
          }
          emptyHint={
            preset.isBuiltin
              ? undefined
              : preset.discovery === "api"
                ? "No models fetched yet — click “Fetch models” above to load this provider's live list."
                : "Type the exact model id below."
          }
        />
        <p className="text-[11px] text-muted-foreground">
          {textModels.length > 0
            ? `${textModels.length} text-generation model(s) from ${preset.vendor}${hiddenCapsLabel ? ` — hidden: ${hiddenCapsLabel} (not compatible with text tasks)` : ""}`
            : "Model list comes straight from the provider's API — no built-in catalogue."}
        </p>
        {modelMissingFromList && (
          <p className="flex items-start gap-1.5 rounded-md border border-amber-300 bg-amber-50 px-2.5 py-2 text-[11px] text-amber-800">
            <TriangleAlert className="mt-0.5 h-3 w-3 shrink-0" />
            <span>
              <strong>{entry.selectedModel}</strong> is not in the provider&apos;s current list — it may be discontinued or unavailable for this account.
              It will be used exactly as saved; nothing is substituted automatically.
            </span>
          </p>
        )}
      </div>

      {/* network access */}
      {preset.capabilities.network && (
        <div className="flex items-start justify-between gap-3 rounded-lg border bg-muted/30 px-3 py-3">
          <div>
            <Label htmlFor="set-aiNetworkAccess" className="cursor-pointer text-sm">Network access</Label>
            <p className="mt-0.5 text-[11px] text-muted-foreground">{preset.capabilities.networkNote}</p>
          </div>
          <Switch
            id="set-aiNetworkAccess"
            checked={network}
            onCheckedChange={(v) => {
              setGlobal((g) => ({ ...g, aiNetworkAccess: v ? "true" : "false" }));
              queueSave({ kind: "global", field: "aiNetworkAccess", value: v ? "true" : "false" });
            }}
          />
        </div>
      )}

      {/* 6 — Connection status */}
      <div className="flex flex-wrap items-center gap-2">
        <span className={cn("inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-semibold", conn.cls)}>
          <span className={cn("h-1.5 w-1.5 rounded-full", conn.dot)} />
          {conn.label}
        </span>
        {entry.connection.checkedAt && (
          <span className="text-[11px] text-muted-foreground">
            checked {new Date(entry.connection.checkedAt).toLocaleString()}
            {entry.connection.message ? ` — ${entry.connection.message}` : ""}
          </span>
        )}
        {testResult && !testResult.ok && (
          <span className="flex items-center gap-1 text-[11px] font-medium text-destructive">
            <X className="h-3 w-3" /> {testResult.error}
          </span>
        )}
        {testResult && testResult.ok && (
          <span className="flex items-center gap-1 text-[11px] font-medium text-emerald-700">
            <Check className="h-3 w-3" /> {testResult.providerLabel} / {testResult.model} · {testResult.latencyMs}ms · {testResult.promptTokens + testResult.completionTokens} tokens · {formatAiCost(testResult.costUsd)}
          </span>
        )}
      </div>

      {/* 7 — Auto-save status */}
      <div className="flex flex-wrap items-center gap-2 rounded-lg border bg-muted/30 px-3 py-2.5">
        <p className="text-[11px] text-muted-foreground">
          Changes are saved automatically to the server database (debounced, audit-logged). API keys are stored server-side only.
        </p>
        <span className="ml-auto inline-flex items-center gap-1.5 text-xs font-semibold">
          {save.status === "saving" && (
            <span className="inline-flex items-center gap-1.5 text-muted-foreground">
              <Loader2 className="h-3.5 w-3.5 animate-spin" /> Saving…
            </span>
          )}
          {save.status === "saved" && (
            <span className="inline-flex items-center gap-1.5 text-emerald-700">
              <Check className="h-3.5 w-3.5" /> Saved
            </span>
          )}
          {save.status === "failed" && (
            <>
              <span className="inline-flex items-center gap-1.5 text-destructive">
                <TriangleAlert className="h-3.5 w-3.5" /> Save failed — your changes are kept
              </span>
              <Button type="button" variant="outline" size="sm" className="h-7" onClick={retrySave}>
                <RotateCcw className="h-3 w-3" /> Retry
              </Button>
            </>
          )}
          {save.status === "idle" && <span className="text-muted-foreground">All changes saved</span>}
        </span>
        {save.status === "failed" && save.error && (
          <p className="w-full font-mono text-[10px] text-destructive/80">{save.error}</p>
        )}
      </div>

      {/* Usage ledger (collapsed by default to keep the page minimal) */}
      <Collapsible open={ledgerOpen} onOpenChange={setLedgerOpen}>
        <div className="overflow-hidden rounded-lg border">
          <CollapsibleTrigger asChild>
            <button type="button" className="flex w-full items-center gap-2 px-3 py-2 text-left text-xs font-semibold hover:bg-muted/40" aria-expanded={ledgerOpen}>
              <Gauge className="h-3.5 w-3.5 text-muted-foreground" />
              Usage ledger
              <span className="font-normal text-muted-foreground">— every completion, tokens, cost</span>
              <ChevronRight className={cn("ml-auto h-3.5 w-3.5 text-muted-foreground transition-transform", ledgerOpen && "rotate-90")} />
            </button>
          </CollapsibleTrigger>
          <CollapsibleContent>
            <div className="border-t px-3 py-3">
              <div className="mb-2 flex items-center justify-between">
                <div className="grid flex-1 grid-cols-2 gap-2 sm:grid-cols-4">
                  {[
                    { label: "Requests", value: `${usage?.totals.requests ?? 0}`, sub: `${usage?.totals.errors ?? 0} error(s)` },
                    { label: "Tokens in", value: (usage?.totals.promptTokens ?? 0).toLocaleString(), sub: "prompt" },
                    { label: "Tokens out", value: (usage?.totals.completionTokens ?? 0).toLocaleString(), sub: "completion" },
                    { label: "Cost", value: formatAiCost(usage && usage.totals.pricedRequests > 0 ? usage.totals.costUsd : null), sub: `${usage?.totals.pricedRequests ?? 0}/${usage?.totals.requests ?? 0} priced` },
                  ].map((s) => (
                    <div key={s.label} className="rounded-lg border bg-card p-2">
                      <p className="text-[10px] font-medium uppercase tracking-wide text-muted-foreground">{s.label}</p>
                      <p className="mt-0.5 truncate text-sm font-semibold tabular-nums">{s.value}</p>
                      <p className="text-[10px] text-muted-foreground">{s.sub}</p>
                    </div>
                  ))}
                </div>
                <Button type="button" variant="ghost" size="sm" className="ml-2 h-7 px-2 text-[11px]" onClick={() => void loadUsage()}>
                  <RefreshCw className="h-3 w-3" /> Refresh
                </Button>
              </div>
              <div className="max-h-56 overflow-y-auto rounded-lg border">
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
                    {(usage?.recent.length ?? 0) === 0 && (
                      <tr><td colSpan={6} className="px-2.5 py-3 text-center text-muted-foreground">No AI calls recorded yet — run a test or an agent.</td></tr>
                    )}
                    {(usage?.recent ?? []).map((r) => (
                      <tr key={r.id} className="border-t align-top">
                        <td className="whitespace-nowrap px-2.5 py-1.5 text-muted-foreground">{new Date(r.createdAt).toLocaleTimeString()}</td>
                        <td className="px-2.5 py-1.5 font-mono text-[11px]">{r.providerLabel}<span className="block text-muted-foreground">{r.model}</span></td>
                        <td className="px-2.5 py-1.5 font-mono text-[11px] text-muted-foreground">{r.operation}</td>
                        <td className="whitespace-nowrap px-2.5 py-1.5 text-right tabular-nums">
                          {(r.totalTokens ?? 0).toLocaleString()}{r.tokensEstimated ? "~" : ""}
                        </td>
                        <td className="whitespace-nowrap px-2.5 py-1.5 text-right tabular-nums">{r.pricingKnown ? formatAiCost(r.costUsd) : "—"}</td>
                        <td className="px-2.5 py-1.5 text-right">
                          <Badge variant={r.status === "SUCCESS" ? "secondary" : "destructive"} className="text-[10px]">{r.status}</Badge>
                          {r.errorMessage && <span className="block max-w-40 truncate text-[10px] text-destructive" title={r.errorMessage}>{r.errorMessage}</span>}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </CollapsibleContent>
        </div>
      </Collapsible>
    </div>
  );
}
