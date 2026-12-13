"use client";

import { useEffect, useState } from "react";
import { CheckCircle2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { useDockStore } from "@/components/chat/dock-store";
import type { ChatLanguage } from "@/lib/chat/chat-i18n";

type Settings = {
  language: ChatLanguage;
  showThinking: boolean;
  sendWithEnter: boolean;
  homeSearchMemory: boolean;
  aiPersonalisation: boolean;
};

const DEFAULT_SETTINGS: Settings = {
  language: "en",
  showThinking: false,
  sendWithEnter: true,
  homeSearchMemory: true,
  aiPersonalisation: true,
};

export function PortalSettingsForm({ userId, role }: { userId: string; role: "member" | "agent" }) {
  const [settings, setSettings] = useState<Settings>(DEFAULT_SETTINGS);
  const [saved, setSaved] = useState(false);
  const [loaded, setLoaded] = useState(false);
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

  const toggles: { key: keyof Settings; label: string; description: string }[] = [
    { key: "showThinking", label: "Show thinking process", description: "Display a short summary of how the assistant reached an answer." },
    { key: "sendWithEnter", label: "Send message with Enter", description: "Use Shift + Enter for a new line." },
    { key: "homeSearchMemory", label: "Home search memory", description: "Let the assistant use your saved home-search preferences." },
    { key: "aiPersonalisation", label: "Personalised answers", description: "Use your past questions and saved preferences to tailor replies." },
  ];

  return (
    <Card>
      <CardHeader>
        <CardTitle>Settings</CardTitle>
        <CardDescription>Saved on this device for now. No default AI model selector is shown.</CardDescription>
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
          {toggles.map((toggle) => (
            <label key={toggle.key} className="flex items-start gap-3 rounded-lg border p-4">
              <input
                type="checkbox"
                checked={Boolean(settings[toggle.key])}
                onChange={(event) => update(toggle.key, event.target.checked as never)}
                className="mt-1 h-4 w-4"
              />
              <span>
                <span className="block text-sm font-medium">{toggle.label}</span>
                <span className="mt-0.5 block text-sm text-muted-foreground">{toggle.description}</span>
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
