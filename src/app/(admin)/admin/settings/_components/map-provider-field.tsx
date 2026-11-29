"use client";

import { TriangleAlert } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  DEFAULT_MAP_PROVIDER,
  MAP_PROVIDERS,
  getMapProvider,
} from "@/lib/map-providers";

/**
 * Curated dropdown for the map tiles provider. Admins pick a provider (or a
 * custom style URL) instead of typing an arbitrary string, so the maps can
 * never be broken by a typo.
 */
export function MapProviderField({
  values,
  setValue,
}: {
  values: Record<string, string>;
  setValue: (key: string, v: string) => void;
}) {
  const selected = getMapProvider(values.mapProvider) ?? getMapProvider(DEFAULT_MAP_PROVIDER)!;
  const apiKey = values.mapProviderApiKey ?? "";
  const customUrl = values.mapCustomStyleUrl ?? "";
  const missingKey = selected.requiresKey && apiKey.trim() === "";
  const missingUrl = selected.needsCustomUrl && customUrl.trim() === "";

  return (
    <div className="grid gap-4">
      <div className="grid gap-1.5">
        <Label htmlFor="set-mapProvider">Map tiles provider</Label>
        <Select value={selected.id} onValueChange={(v) => setValue("mapProvider", v)}>
          <SelectTrigger id="set-mapProvider" className="w-full md:w-80">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {MAP_PROVIDERS.map((p) => (
              <SelectItem key={p.id} value={p.id}>
                <span className="flex items-center gap-2">
                  <span className="flex items-center gap-0.5" aria-hidden>
                    {p.swatch.map((c, i) => (
                      <span
                        key={i}
                        className="h-2.5 w-2.5 rounded-full border border-black/10"
                        style={{ backgroundColor: c }}
                      />
                    ))}
                  </span>
                  <span className="font-medium">{p.vendor}</span>
                  <span className="text-muted-foreground">— {p.label}</span>
                </span>
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <p className="font-mono text-[11px] text-muted-foreground">mapProvider</p>
      </div>

      <div className="rounded-lg border bg-muted/30 p-3">
        <p className="text-sm font-medium">{selected.vendor} · {selected.label}</p>
        <p className="mt-1 text-xs text-muted-foreground">{selected.description}</p>
        <p className="mt-2 text-[11px] leading-relaxed text-muted-foreground">{selected.licenseNote}</p>
        {missingKey && (
          <p className="mt-2 flex items-center gap-1.5 text-[11px] font-medium text-destructive">
            <TriangleAlert className="h-3 w-3" />
            No API key saved yet — maps will keep using the Positron fallback until a key is added below.
          </p>
        )}
        {missingUrl && (
          <p className="mt-2 flex items-center gap-1.5 text-[11px] font-medium text-destructive">
            <TriangleAlert className="h-3 w-3" />
            No style URL saved yet — maps will keep using the Positron fallback until a https style JSON URL is added below.
          </p>
        )}
      </div>

      {selected.requiresKey && (
        <div className="grid gap-1.5">
          <Label htmlFor="set-mapProviderApiKey">API key</Label>
          <Input
            id="set-mapProviderApiKey"
            value={apiKey}
            onChange={(e) => setValue("mapProviderApiKey", e.target.value)}
            placeholder="Paste your MapTiler API key"
            className="font-mono text-xs"
            autoComplete="off"
          />
          <p className="font-mono text-[11px] text-muted-foreground">
            mapProviderApiKey —{" "}
            {selected.keySignupUrl && (
              <a href={selected.keySignupUrl} target="_blank" rel="noreferrer" className="underline">
                get a free key
              </a>
            )}
          </p>
        </div>
      )}

      {selected.needsCustomUrl && (
        <div className="grid gap-1.5">
          <Label htmlFor="set-mapCustomStyleUrl">Custom style URL</Label>
          <Input
            id="set-mapCustomStyleUrl"
            value={customUrl}
            onChange={(e) => setValue("mapCustomStyleUrl", e.target.value)}
            placeholder="https://your-host.example.com/style.json"
            className="font-mono text-xs"
          />
          <p className="font-mono text-[11px] text-muted-foreground">
            mapCustomStyleUrl — must point to a MapLibre style JSON over https
          </p>
        </div>
      )}
    </div>
  );
}
