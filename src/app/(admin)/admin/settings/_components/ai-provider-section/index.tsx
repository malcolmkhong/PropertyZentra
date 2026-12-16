"use client";

/** [INPUT]: depends on provider-config/models/test APIs, provider presets and customProviderPresetFrom
 * [OUTPUT]: exports AiProviderSection for Settings → AI provider, supporting static and enabled custom providers
 * [POS]: settings UI shell; per-provider state and auto-save actions, custom provider selection/model fetch/test routing
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */
/** AI provider section — main shell: config/usage loading, provider actions and section layout. */
import { useCallback, useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { Loader2, RotateCcw, TriangleAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import type { SelectOption } from "@/components/shared/select-with-custom";
import {
  DEFAULT_AI_PROVIDER,
  customProviderPresetFrom,
  getAiProvider,
  isTextModel,
  summarizeCapabilities,
  type AiModelInfo,
  type ModelCapability,
} from "@/lib/ai/providers";
import { ApiError, apiJson, errorMessage } from "@/lib/core/api-client";
import {
  emptyProvider,
  modelHint,
  type CustomProviderState,
  type FetchErrorKind,
  type GlobalState,
  type ProviderState,
  type TestResult,
  type UsagePayload,
} from "./ai-provider-types";
import { useAutoSaveQueue } from "./use-auto-save-queue";
import { CapabilityLine } from "./capability-chips";
import { ProviderPicker } from "./provider-picker";
import { ApiKeyField } from "./api-key-field";
import { EndpointFields } from "./endpoint-fields";
import { ModelFields } from "./model-fields";
import { AutoSaveStatusBar, ConnectionStatusLine } from "./status-bars";
import { UsageLedger } from "./usage-ledger";
import { CreditPrices } from "./credit-prices";

export function AiProviderSection() {
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [providers, setProviders] = useState<Record<string, ProviderState>>({});
  const [customProviders, setCustomProviders] = useState<CustomProviderState[]>([]);
  const [global, setGlobal] = useState<GlobalState>({ aiProvider: DEFAULT_AI_PROVIDER, aiNetworkAccess: "false", aiCustomFlavor: "openai" });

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

  // auto-save state machine
  const { save, queueSave, retrySave } = useAutoSaveQueue({ setProviders, setKeyMode, setKeyDraft });

  const staticPreset = getAiProvider(global.aiProvider);
  const selectedCustom = customProviders.find((provider) => provider.providerId === global.aiProvider);
  // false until the admin picks a supported provider (fresh install, deleted custom provider, or old value)
  const providerChosen = Boolean(staticPreset || selectedCustom?.isEnabled);
  const preset = staticPreset
    ?? (selectedCustom
      ? customProviderPresetFrom({
          providerKey: selectedCustom.providerKey,
          displayName: selectedCustom.displayName,
          apiType: selectedCustom.apiType,
          gatewayProviderPath: selectedCustom.gatewayProviderPath,
          discoveryEndpoint: selectedCustom.discoveryEndpoint,
        })
      : getAiProvider(DEFAULT_AI_PROVIDER)!);
  const entry = providers[preset.id] ?? emptyProvider();

  // --- initial load ---------------------------------------------------------
  const loadConfig = useCallback(async () => {
    try {
      const data = await apiJson<{ providers: Record<string, ProviderState>; customProviders?: CustomProviderState[]; global: GlobalState }>("/api/admin/ai/provider-config");
      setProviders(data.providers);
      setCustomProviders(data.customProviders ?? []);
      setGlobal(data.global);
      setLoadError(null);
    } catch (error) {
      setLoadError(errorMessage(error, "Failed to load provider configuration"));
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
    setGlobal((current) => ({ ...current, aiProvider: id }));
    queueSave({ kind: "global", field: "aiProvider", value: id });
  }

  async function fetchModels() {
    setFetching(true);
    setFetchError(null);
    try {
      const data = await apiJson<{
        ok: true; count: number; pages: number; models: AiModelInfo[]; provider: ProviderState;
      }>("/api/admin/ai/models", { method: "POST", body: JSON.stringify({ providerId: preset.id }) });
      setProviders((current) => ({ ...current, [preset.id]: data.provider }));
      toast.success(`Fetched ${data.count} model(s) from ${preset.vendor} (${data.pages} page${data.pages === 1 ? "" : "s"})`);
    } catch (error) {
      const message = errorMessage(error, "Model fetch failed");
      const kind = error instanceof ApiError && error.kind ? (error.kind as FetchErrorKind) : "request";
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
      setProviders((current) => ({ ...current, [preset.id]: data.provider }));
      setKeyMode("hidden");
      setKeyDraft("");
      toast.success(`${preset.vendor} API key removed`);
    } catch (error) {
      toast.error(errorMessage(error, "Failed to remove the key"));
    } finally {
      setRemovingKey(false);
    }
  }

  async function runTest() {
    setTesting(true);
    setTestResult(null);
    try {
      const data = await apiJson<TestResult & { ok: boolean }>("/api/admin/ai/test", { method: "POST", body: JSON.stringify({ providerId: preset.id }) });
      setTestResult(data);
      if (data.ok) toast.success(`${data.providerLabel} responded in ${data.latencyMs}ms`);
      else toast.error("Connection test failed — see details below");
      await loadConfig(); // refresh the connection badge recorded server-side
      void loadUsage();
    } catch (error) {
      setTestResult({ ok: false, providerLabel: preset.vendor, error: errorMessage(error, "Test failed") });
    } finally {
      setTesting(false);
    }
  }

  // --- derived --------------------------------------------------------------

  const allModels = entry.modelsCache.models;
  const textModels = useMemo(() => allModels.filter(isTextModel), [allModels]);
  const hiddenCapabilityCounts = useMemo(() => summarizeCapabilities(allModels), [allModels]);
  // Providers without a listing API fall back to the models declared in the registry
  const fallbackModels = textModels.length > 0 ? textModels : preset.knownModels.filter(isTextModel);
  const modelOptions: SelectOption[] = useMemo(
    () =>
      fallbackModels.map((model) => ({
        value: model.id,
        label: model.label ?? model.id,
        hint: modelHint(model),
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
    !allModels.some((model) => model.id === entry.selectedModel.trim());

  const supportsCustomBaseUrl = preset.requiresBaseUrl || preset.defaultBaseUrl !== null;
  const networkAccessOn = global.aiNetworkAccess === "true";

  const hiddenCapsLabel = (Object.entries(hiddenCapabilityCounts) as [ModelCapability, number][])
    .map(([capability, count]) => `${count} ${capability}`)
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
      <ProviderPicker value={providerChosen ? preset.id : ""} providers={providers} customProviders={customProviders} onChange={switchProvider} />

      {!providerChosen && (
        <div className="flex items-start gap-2 rounded-lg border border-amber-300 bg-amber-50 p-3 text-xs text-amber-900">
          <TriangleAlert className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          <span>
            <strong>No AI provider chosen yet.</strong> The AI assistant and the copilots stay off until you pick a
            provider above and add its API key and model.
          </span>
        </div>
      )}

      {providerChosen && (<>
      {/* compact capability line */}
      <CapabilityLine preset={preset} />

      {/* 2 — API key */}
      <ApiKeyField
          preset={preset}
          entry={entry}
          keyMode={keyMode}
          keyDraft={keyDraft}
          removingKey={removingKey}
          onReplace={() => setKeyMode("replace")}
          onCancelReplace={() => { setKeyMode("hidden"); setKeyDraft(""); }}
          onKeyDraftChange={(value) => {
            setKeyDraft(value);
            queueSave({ kind: "provider", field: "apiKey", value, providerId: preset.id });
          }}
          onRemoveKey={() => void removeApiKey()}
        />

      {/* 3 — Base URL + wire protocol for the custom preset */}
      <EndpointFields
        preset={preset}
        supportsCustomBaseUrl={supportsCustomBaseUrl}
        baseUrl={entry.baseUrl}
        onBaseUrlChange={(v) => {
          setProviders((current) => ({ ...current, [preset.id]: { ...(current[preset.id] ?? emptyProvider()), baseUrl: v } }));
          queueSave({ kind: "provider", field: "baseUrl", value: v, providerId: preset.id });
        }}
        customFlavor={global.aiCustomFlavor}
        onCustomFlavorChange={(v) => { setGlobal((current) => ({ ...current, aiCustomFlavor: v })); queueSave({ kind: "global", field: "aiCustomFlavor", value: v }); }}
      />

      {/* 4 — Fetch models, 5 — Model selector */}
      <ModelFields
        preset={preset}
        entry={entry}
        modelCount={allModels.length}
        textModelCount={textModels.length}
        hiddenCapsLabel={hiddenCapsLabel}
        modelOptions={modelOptions}
        modelMissingFromList={modelMissingFromList}
        missingKey={missingKey}
        missingBaseUrl={missingBaseUrl}
        fetching={fetching}
        fetchError={fetchError}
        testing={testing}
        saving={save.status === "saving"}
        onFetchModels={() => void fetchModels()}
        onRunTest={() => void runTest()}
        onModelChange={(v) => {
          setProviders((current) => ({ ...current, [preset.id]: { ...(current[preset.id] ?? emptyProvider()), selectedModel: v } }));
          queueSave({ kind: "provider", field: "selectedModel", value: v, providerId: preset.id });
        }}
      />

      {/* network access */}
      {preset.capabilities.network && (
        <div className="flex items-start justify-between gap-3 rounded-lg border bg-muted/30 px-3 py-3">
          <div>
            <Label htmlFor="set-aiNetworkAccess" className="cursor-pointer text-sm">Network access</Label>
            <p className="mt-0.5 text-[11px] text-muted-foreground">{preset.capabilities.networkNote}</p>
          </div>
          <Switch
            id="set-aiNetworkAccess"
            checked={networkAccessOn}
            onCheckedChange={(v) => {
              setGlobal((current) => ({ ...current, aiNetworkAccess: v ? "true" : "false" }));
              queueSave({ kind: "global", field: "aiNetworkAccess", value: v ? "true" : "false" });
            }}
          />
        </div>
      )}

      {/* 6 — Connection status */}
      <ConnectionStatusLine entry={entry} testResult={testResult} />

      {/* 7 — Auto-save status */}
      <AutoSaveStatusBar save={save} onRetry={retrySave} />

      {/* Credit prices of the configured models (what members and agents pay per reply) */}
      <CreditPrices providers={providers} activeProviderId={preset.id} />

      {/* Usage ledger (collapsed by default to keep the page minimal) */}
      <UsageLedger usage={usage} open={ledgerOpen} onOpenChange={setLedgerOpen} onRefresh={() => void loadUsage()} />
      </>)}
    </div>
  );
}
