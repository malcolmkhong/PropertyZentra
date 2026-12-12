"use client";

/** AI provider section — debounced, single-flight auto-save queue for global and per-provider fields. */
import { useCallback, useRef, useState, type Dispatch, type SetStateAction } from "react";
import { apiJson, errorMessage } from "@/lib/core/api-client";
import { emptyProvider, type ProviderState, type SaveItem, type SaveState } from "./ai-provider-types";

/**
 * Auto-save queue: debounced, single-flight, keeps latest value per field,
 * retains unsaved changes on failure and offers a retry.
 */
export function useAutoSaveQueue({
  setProviders,
  setKeyMode,
  setKeyDraft,
}: {
  setProviders: Dispatch<SetStateAction<Record<string, ProviderState>>>;
  setKeyMode: Dispatch<SetStateAction<"hidden" | "replace">>;
  setKeyDraft: Dispatch<SetStateAction<string>>;
}) {
  const [save, setSave] = useState<SaveState>({ status: "idle" });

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
          const globalItems = batch.filter(([, item]) => item.kind === "global").map(([, item]) => ({ key: item.field, value: item.value }));
          if (globalItems.length > 0) {
            await apiJson("/api/admin/settings", { method: "PUT", body: JSON.stringify({ settings: globalItems }) });
          }
          const providerPatches = new Map<string, Record<string, string>>();
          for (const [, item] of batch) {
            if (item.kind !== "provider" || !item.providerId) continue;
            const patch = providerPatches.get(item.providerId) ?? {};
            patch[item.field] = item.value;
            providerPatches.set(item.providerId, patch);
          }
          for (const [providerId, patch] of providerPatches) {
            const data = await apiJson<{ provider: ProviderState }>("/api/admin/ai/provider-config", {
              method: "PUT",
              body: JSON.stringify({ providerId, patch }),
            });
            setProviders((current) => ({ ...current, [providerId]: { ...(current[providerId] ?? emptyProvider()), ...data.provider } }));
            if ("apiKey" in patch) {
              setKeyMode("hidden");
              setKeyDraft("");
            }
          }
          setSave({ status: "saved" });
          if (savedTimer.current) clearTimeout(savedTimer.current);
          savedTimer.current = setTimeout(() => setSave({ status: "idle" }), 2500);
        } catch (error) {
          // retain unsaved changes — re-queue (never clobber a newer queued value)
          const message = errorMessage(error, "Save failed");
          for (const [key, item] of batch) if (!pending.current.has(key)) pending.current.set(key, item);
          setSave({ status: "failed", error: message });
          break;
        }
      }
    } finally {
      inflight.current = false;
    }
    if (!inflight.current && pending.current.size > 0) void flushSave();
  }, [setProviders, setKeyMode, setKeyDraft]);

  const queueSave = useCallback((item: SaveItem) => {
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

  return { save, queueSave, retrySave };
}
