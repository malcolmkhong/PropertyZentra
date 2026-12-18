"use client";

/**
 * [INPUT]: depends on map style resolution and the cached /api/map/style endpoint
 * [OUTPUT]: exports MapStyleProvider and useMapStyle for public map components
 * [POS]: client map style boundary; renders the default immediately and fetches admin-selected style only when no server value is supplied
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */
import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { DEFAULT_MAP_PROVIDER, resolveMapStyle, type ResolvedMapStyle } from "@/lib/map/map-providers";

const DEFAULT_STYLE: ResolvedMapStyle = resolveMapStyle(DEFAULT_MAP_PROVIDER, "");
const STYLE_ENDPOINT = "/api/map/style";

/**
 * Carries the admin-selected map style down to every MapView on public pages.
 * The public layout renders immediately with the default; when no server value
 * is provided, the provider fetches the resolved setting client-side.
 */
const MapStyleContext = createContext<ResolvedMapStyle>(DEFAULT_STYLE);

export function MapStyleProvider({ value, children }: { value?: ResolvedMapStyle | null; children: ReactNode }) {
  const [remote, setRemote] = useState<ResolvedMapStyle | null>(null);

  useEffect(() => {
    if (value) return;
    let cancelled = false;
    fetch(STYLE_ENDPOINT, { cache: "force-cache" })
      .then((response) => (response.ok ? (response.json() as Promise<ResolvedMapStyle>) : null))
      .then((style) => {
        if (!cancelled && style) setRemote(style);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [value]);

  const resolved = useMemo<ResolvedMapStyle>(() => {
    const style = value ?? remote ?? DEFAULT_STYLE;
    if (style.fallbackUsed && style.warning && style.providerId !== DEFAULT_STYLE.providerId) {
      console.warn("[MapStyle]", style.warning);
    }
    return style;
  }, [value, remote]);

  return <MapStyleContext.Provider value={resolved}>{children}</MapStyleContext.Provider>;
}

export function useMapStyle(): ResolvedMapStyle {
  return useContext(MapStyleContext);
}
