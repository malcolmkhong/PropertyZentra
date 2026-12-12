"use client";

/** AI provider section — connection status line (step 6) and auto-save status bar (step 7). */
import { Check, Loader2, RotateCcw, TriangleAlert, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { formatAiCost } from "@/lib/ai/providers";
import { formatDateTime } from "@/lib/core/format";
import { cn } from "@/lib/core/utils";
import { CONNECTION_META, type ProviderState, type SaveState, type TestResult } from "./ai-provider-types";

export function ConnectionStatusLine({ entry, testResult }: { entry: ProviderState; testResult: TestResult | null }) {
  const conn = CONNECTION_META[entry.connection.status];
  return (
    <div className="flex flex-wrap items-center gap-2">
      <span className={cn("inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-semibold", conn.cls)}>
        <span className={cn("h-1.5 w-1.5 rounded-full", conn.dot)} />
        {conn.label}
      </span>
      {entry.connection.checkedAt && (
        <span className="text-[11px] text-muted-foreground">
          checked {formatDateTime(entry.connection.checkedAt)}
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
  );
}

export function AutoSaveStatusBar({ save, onRetry }: { save: SaveState; onRetry: () => void }) {
  return (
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
            <Button type="button" variant="outline" size="sm" className="h-7" onClick={onRetry}>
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
  );
}
