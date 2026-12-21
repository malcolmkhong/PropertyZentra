/**
 * [INPUT]: depends on browser local storage, the dock language store and /api/account/consent
 * [OUTPUT]: exports PortalSettingsForm with language preference, consent labels and persisted portal settings
 * [POS]: shared member/agent settings island; labels AI memory consistently with the account consent screen
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */
"use client";

import { useCallback, useEffect, useState } from "react";
import { CheckCircle2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { apiJson, errorMessage } from "@/lib/core/api-client";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { useDockStore } from "@/components/chat/dock-store";
import type { ChatLanguage } from "@/lib/chat/chat-i18n";

type Settings = {
  language: ChatLanguage;
};

const DEFAULT_SETTINGS: Settings = {
  language: "en",
};

type ConsentRow = { consentType: string; status: string };
const CONSENT_LABELS: Record<string, string> = {
  AI_MEMORY: "AI memory — let the assistant remember saved facts and preferences",
  AI_PRODUCT_ANALYSIS: "Personalised answers — use past questions to improve replies",
  AI_PROCESSING_INTERNAL: "Internal AI processing",
  MODEL_TRAINING: "Model training",
  CROSS_BORDER_AI: "Cross-border AI processing (required for the assistant)",
};

export function PortalSettingsForm({ userId, role }: { userId: string; role: "member" | "agent" }) {
  const [settings, setSettings] = useState<Settings>(DEFAULT_SETTINGS);
  const [saved, setSaved] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [consents, setConsents] = useState<ConsentRow[]>([]);
  const storeLanguage = useDockStore((state) => state.language);
  const setStoreLanguage = useDockStore((state) => state.setLanguage);
  const storageKey = `propertyzentra:settings:${role}:${userId}`;

  useEffect(() => {
    let cancelled = false;
    queueMicrotask(() => {
      if (cancelled) return;
      try {
        const raw = window.localStorage.getItem(storageKey);
        if (raw) setSettings({ ...DEFAULT_SETTINGS, ...(JSON.parse(raw) as Partial<Settings>) });
      } catch {
        // keep defaults if local storage is unavailable or corrupt
      }
      setLoaded(true);
    });
    return () => { cancelled = true; };
  }, [storageKey]);

  useEffect(() => {
    if (loaded) setStoreLanguage(settings.language);
  }, [loaded, settings.language, setStoreLanguage]);

  function update<K extends keyof Settings>(key: K, value: Settings[K]) {
    setSettings((prev) => ({ ...prev, [key]: value }));
    setSaved(false);
  }

  function save() {
    window.localStorage.setItem(storageKey, JSON.stringify(settings));
    setSaved(true);
  }

  const loadConsents = useCallback(async () => {
    try {
      const data = await apiJson<{ consents: ConsentRow[] }>("/api/account/consent");
      setConsents(data.consents ?? []);
    } catch (e) {
      toast.error(errorMessage(e, "Could not load consent settings"));
    }
  }, []);

  useEffect(() => { void loadConsents(); }, [loadConsents]);

  async function updateConsent(consentType: string, active: boolean) {
    try {
      const result = await apiJson<{ ok: boolean; error?: string }>("/api/account/consent", {
        method: "PUT",
        body: JSON.stringify({ consentType, active, policyVersion: "2026-12-13" }),
      });
      if (!result.ok) throw new Error(result.error ?? "Could not update consent");
      await loadConsents();
    } catch (e) {
      toast.error(errorMessage(e, "Could not update consent"));
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Settings</CardTitle>
        <CardDescription>Language is saved on this device. AI consent settings sync to your account.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-5">
        <label className="block max-w-sm">
          <span className="mb-1.5 block text-sm font-medium">Language</span>
          <select
            value={settings.language}
            onChange={(event) => update("language", event.target.value as ChatLanguage)}
            className="w-full rounded-md border bg-background px-3 py-2 text-sm"
          >
            <option value="en">English</option>
            <option value="ms">Bahasa Melayu</option>
            <option value="zh">中文</option>
          </select>
        </label>

        <div className="space-y-3">
          {consents.map((consent) => (
            <label key={consent.consentType} className="flex items-start gap-3 rounded-lg border p-4">
              <input
                type="checkbox"
                checked={consent.status === "ACTIVE"}
                onChange={(event) => void updateConsent(consent.consentType, event.target.checked)}
                className="mt-1 h-4 w-4"
              />
              <span>
                <span className="block text-sm font-medium">{CONSENT_LABELS[consent.consentType] ?? consent.consentType.replaceAll("_", " ")}</span>
                <span className="mt-0.5 block text-sm text-muted-foreground">Status: {consent.status}</span>
              </span>
            </label>
          ))}
        </div>

        <div className="flex items-center gap-3">
          <Button onClick={save} disabled={!loaded}>Save settings</Button>
          {saved && <span className="flex items-center gap-1.5 text-sm text-emerald-700"><CheckCircle2 className="h-4 w-4" /> Saved</span>}
        </div>
        <p className="text-xs text-muted-foreground">
          Current dock language: {storeLanguage === "en" ? "English" : storeLanguage === "ms" ? "Bahasa Melayu" : "中文"}
        </p>
      </CardContent>
    </Card>
  );
}
