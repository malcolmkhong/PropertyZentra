"use client";

import { createContext, useContext, useMemo, type ReactNode } from "react";
import { DEFAULT_MAP_PROVIDER, resolveMapStyle, type ResolvedMapStyle } from "@/lib/map-providers";

const DEFAULT_STYLE: ResolvedMapStyle = resolveMapStyle(DEFAULT_MAP_PROVIDER, "", "");

/**
 * Carries the admin-selected map style (resolved server-side from platform
 * settings) down to every MapView on public pages. Falls back to the site
 * default when no provider was set by the server.
 */
const MapStyleContext = createContext<ResolvedMapStyle>(DEFAULT_STYLE);

export function MapStyleProvider({ value, children }: { value: ResolvedMapStyle | null; children: ReactNode }) {
  const resolved = useMemo<ResolvedMapStyle>(() => {
    if (value) {
      if (value.fallbackUsed && value.warning) console.warn("[MapStyle]", value.warning);
      return value;
    }
    return DEFAULT_STYLE;
  }, [value]);

  return <MapStyleContext.Provider value={resolved}>{children}</MapStyleContext.Provider>;
}

export function useMapStyle(): ResolvedMapStyle {
  return useContext(MapStyleContext);
}
