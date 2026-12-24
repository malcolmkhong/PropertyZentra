"use client";

/** AI provider section — model discovery row with Test connection (step 4) and the model selector (step 5). */
import { Loader2, PlugZap, RefreshCw, TriangleAlert, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { SelectWithCustom, type SelectOption } from "@/components/shared/select-with-custom";
import type { AiProviderPreset } from "@/lib/ai/providers";
import { formatDateTime } from "@/lib/core/format";
import { FETCH_ERROR_LABEL, type FetchErrorKind, type ProviderState } from "./ai-provider-types";

export function ModelFields({
  preset,
  entry,
  modelCount,
  textModelCount,
  hiddenCapsLabel,
  modelOptions,
  modelMissingFromList,
  missingKey,
  missingBaseUrl,
  fetching,
  fetchError,
  testing,
  saving,
  onFetchModels,
  onRunTest,
  onModelChange,
}: {
  preset: AiProviderPreset;
  entry: ProviderState;
  modelCount: number;
  textModelCount: number;
  hiddenCapsLabel: string;
  modelOptions: SelectOption[];
  modelMissingFromList: boolean;
  missingKey: boolean;
  missingBaseUrl: boolean;
  fetching: boolean;
  fetchError: { kind: FetchErrorKind; message: string } | null;
  testing: boolean;
  saving: boolean;
  onFetchModels: () => void;
  onRunTest: () => void;
  onModelChange: (value: string) => void;
}) {
  return (
    <>
      {/* 4 — Fetch models */}
      <div className="grid gap-1.5">
        <div className="flex flex-wrap items-center gap-2">
          {preset.discovery !== "none" ? (
            <Button type="button" variant="outline" size="sm" onClick={onFetchModels} disabled={fetching}>
              {fetching ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="h-3.5 w-3.5" />}
              {modelCount > 0 ? "Refresh model list" : "Fetch models"}
            </Button>
          ) : (
            <span className="text-[11px] text-muted-foreground">
              {preset.vendor} does not offer a model listing API — enter the model id below (their docs list current ids, e.g. MiniMax-M2.5).
            </span>
          )}
          {preset.discovery === "static" && (
            <span className="text-[11px] text-muted-foreground">Built-in provider — the model is fixed by the platform.</span>
          )}
          {entry.modelsCache.syncedAt && (
            <span className="text-[11px] text-muted-foreground">
              {modelCount} model(s) · fetched {formatDateTime(entry.modelsCache.syncedAt)}
            </span>
          )}
          <Tooltip>
            <TooltipTrigger asChild>
              <span tabIndex={0}>
                <Button type="button" size="sm" variant="outline" className="ml-auto" onClick={onRunTest} disabled={testing || saving}>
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
            <Button type="button" variant="outline" size="sm" className="mt-2 h-7" onClick={onFetchModels} disabled={fetching}>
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
          onChange={onModelChange}
          options={modelOptions}
          customItemLabel="Type an exact model id…"
          customPlaceholder={preset.id === "minimax" ? "e.g. MiniMax-M2.5" : "e.g. gpt-4o-mini"}
          selectPlaceholder={entry.selectedModel ? entry.selectedModel : "Select a model"}
          emptyHint={
            preset.discovery === "api"
              ? "No models fetched yet — click “Fetch models” above to load this provider's live list."
              : "Type the exact model id below."
          }
        />
        <p className="text-[11px] text-muted-foreground">
          {textModelCount > 0
            ? `${textModelCount} text-generation model(s) from ${preset.vendor}${hiddenCapsLabel ? ` — hidden: ${hiddenCapsLabel} (not compatible with text tasks)` : ""}`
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
    </>
  );
}
