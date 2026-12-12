"use client";

import { useEffect, useState } from "react";
import { CheckCircle2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

type Memory = {
  areas: string;
  budget: string;
  propertyType: string;
  dealBreaker: string;
  notes: string;
};

const EMPTY: Memory = { areas: "", budget: "", propertyType: "", dealBreaker: "", notes: "" };
const keyFor = (userId: string) => `rumahiq:home-search-memory:${userId}`;

export function HomeSearchMemoryForm({ userId }: { userId: string }) {
  const [value, setValue] = useState<Memory>(EMPTY);
  const [saved, setSaved] = useState(false);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    let cancelled = false;
    queueMicrotask(() => {
      if (cancelled) return;
      try {
        const raw = window.localStorage.getItem(keyFor(userId));
        if (raw) setValue({ ...EMPTY, ...(JSON.parse(raw) as Partial<Memory>) });
      } catch {
        // keep empty form if local storage is unavailable or corrupt
      }
      setLoaded(true);
    });
    return () => { cancelled = true; };
  }, [userId]);

  function update(field: keyof Memory, next: string) {
    setValue((prev) => ({ ...prev, [field]: next }));
    setSaved(false);
  }

  function save() {
    window.localStorage.setItem(keyFor(userId), JSON.stringify(value));
    setSaved(true);
  }

  const fields: { key: keyof Memory; label: string; placeholder: string }[] = [
    { key: "areas", label: "Preferred areas", placeholder: "e.g. Cheras, Mont Kiara, Penang Island" },
    { key: "budget", label: "Budget", placeholder: "e.g. RM 500,000–750,000" },
    { key: "propertyType", label: "Property type", placeholder: "e.g. condominium, landed, new launch" },
    { key: "dealBreaker", label: "Deal breaker", placeholder: "e.g. must have 3 bedrooms, near LRT" },
  ];

  return (
    <Card>
      <CardHeader>
        <CardTitle>Your search preferences</CardTitle>
        <CardDescription>
          Stored on this device for now. Cross-device memory will arrive with the AI assistant memory feature.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {fields.map((field) => (
          <label key={field.key} className="block">
            <span className="mb-1.5 block text-sm font-medium">{field.label}</span>
            <input
              value={value[field.key]}
              onChange={(event) => update(field.key, event.target.value)}
              placeholder={field.placeholder}
              className="w-full rounded-md border bg-background px-3 py-2 text-sm"
            />
          </label>
        ))}
        <label className="block">
          <span className="mb-1.5 block text-sm font-medium">Anything else?</span>
          <textarea
            value={value.notes}
            onChange={(event) => update("notes", event.target.value)}
            rows={4}
            placeholder="Write anything you want your assistant to remember about your home search."
            className="w-full rounded-md border bg-background px-3 py-2 text-sm"
          />
        </label>
        <div className="flex items-center gap-3">
          <Button onClick={save} disabled={!loaded}>Save memory</Button>
          {saved && (
            <span className="flex items-center gap-1.5 text-sm text-emerald-700">
              <CheckCircle2 className="h-4 w-4" /> Saved on this device
            </span>
          )}
        </div>
      </CardContent>
    </Card>
  );
}
