"use client";

import { ExternalLink, TriangleAlert } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  DEFAULT_MAP_PROVIDER,
  MAP_PROVIDERS,
  getMapProvider,
} from "@/lib/map/map-providers";

/**
 * Curated dropdown for the map style. Admins pick one of TomTom's standard
 * styles instead of typing an arbitrary string, so the maps can never be broken
 * by a typo. The API key is stored server-side and never reaches the browser.
 */
export function MapProviderField({
  values,
  setValue,
}: {
  values: Record<string, string>;
  setValue: (key: string, v: string) => void;
}) {
  const selectedId = values.mapProvider || DEFAULT_MAP_PROVIDER;
  const provider = getMapProvider(selectedId) ?? getMapProvider(DEFAULT_MAP_PROVIDER)!;
  const styleOptions = MAP_PROVIDERS;
  const apiKey = values.mapProviderApiKey ?? "";
  const apiKeyMissing = provider.requiresKey && apiKey.trim() === "";

  return (
    <div className="grid gap-4">
      <div className="grid gap-1.5">
        <Label htmlFor="set-mapProvider">Map style</Label>
        <Select value={provider.id} onValueChange={(providerId) => setValue("mapProvider", providerId)}>
          <SelectTrigger id="set-mapProvider" className="w-full md:w-80">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {styleOptions.map((option) => (
              <SelectItem key={option.id} value={option.id}>
                <span className="flex items-center gap-2">
                  <span className="flex items-center gap-0.5" aria-hidden>
                    {option.swatch.map((color) => (
                      <span
                        key={color}
                        className="h-3 w-3 rounded-sm border border-black/10"
                        style={{ backgroundColor: color }}
                      />
                    ))}
                  </span>
                  {option.label}
                </span>
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <p className="text-xs text-muted-foreground">{provider.description}</p>
      </div>

      <div className="grid gap-1.5">
        <Label htmlFor="set-mapProviderApiKey">TomTom API key</Label>
        <Input
          id="set-mapProviderApiKey"
          type="password"
          value={apiKey}
          onChange={(e) => setValue("mapProviderApiKey", e.target.value)}
          placeholder="Your TomTom Maps API key"
          autoComplete="off"
          spellCheck={false}
        />
        <p className="text-xs text-muted-foreground">
          mapProviderApiKey — stored on the server only. The browser never receives it; map requests go through
          our own proxy, which adds the key on the way out.{" "}
          <a
            href={provider.keySignupUrl ?? "https://developer.tomtom.com/maps-api/register"}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1 font-medium text-bronze-dark underline underline-offset-2"
          >
            Get a TomTom key
            <ExternalLink className="h-3 w-3" aria-hidden />
          </a>
        </p>
      </div>

      {apiKeyMissing ? (
        <p className="flex items-start gap-2 rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-900">
          <TriangleAlert className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden />
          <span>
            No TomTom API key is saved yet, so the map tiles will not load. Save a key above to switch the maps on.
          </span>
        </p>
      ) : null}

      <p className="text-xs text-muted-foreground/80">{provider.licenseNote}</p>
    </div>
  );
}
