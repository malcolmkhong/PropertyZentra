/**
 * Map provider registry — ONE renderer for the whole platform: the TomTom Maps SDK
 * (`@tomtom-org/maps-sdk/map`). The SDK owns the basemap style, the vector tiles,
 * the traffic layers and the attribution; this registry only picks which TomTom
 * standard style every map on the site uses.
 *
 * The TomTom API key never reaches the browser: the SDK runs in proxy-credentials
 * mode against our own `/api/map/tomtom` route (see `src/lib/map/tomtom/server.ts`),
 * which injects the key server-side.
 *
 * `resolveMapStyle` stays the single place that turns the admin's `mapProvider`
 * setting into what the client needs. It never throws: an unknown or legacy value
 * falls back to the default style with a warning.
 */

/** TomTom standard style ids (SDK `standardStyleIDs`). */
export type TomTomStyleId =
  | "streetLight"
  | "streetDark"
  | "streetLightDriving"
  | "streetDarkDriving"
  | "monoLight"
  | "monoDark"
  | "streetSatellite";

export type MapProviderId =
  | "tomtom-street-light"
  | "tomtom-street-dark"
  | "tomtom-mono-light"
  | "tomtom-mono-dark"
  | "tomtom-street-satellite"
  | "tomtom-street-light-driving"
  | "tomtom-street-dark-driving";

export type MapProvider = {
  id: MapProviderId;
  /** short label shown in the dropdown */
  label: string;
  /** vendor / host of the tiles */
  vendor: string;
  description: string;
  licenseNote: string;
  /** true → an API key (mapProviderApiKey) must be saved for the provider to work */
  requiresKey: boolean;
  /** signup link shown in the admin UI when a key is required */
  keySignupUrl?: string;
  /** the TomTom style id the SDK loads */
  styleId: TomTomStyleId;
  swatch: string[];
};

export const MAP_PROVIDERS: MapProvider[] = [
  {
    id: "tomtom-street-light",
    label: "Street — light",
    vendor: "TomTom",
    description:
      "TomTom's everyday vector map in light colours. The platform default — quiet basemap that keeps the bronze accents readable.",
    licenseNote: "TomTom Maps SDK for JavaScript. Map data © TomTom and © OpenStreetMap contributors.",
    requiresKey: true,
    keySignupUrl: "https://developer.tomtom.com/maps-api/register",
    styleId: "streetLight",
    swatch: ["#f7f5f2", "#dedbd5", "#9e9e9e"],
  },
  {
    id: "tomtom-street-dark",
    label: "Street — dark",
    vendor: "TomTom",
    description:
      "The same street map in dark colours. Easier on the eyes at night and in the logged-in portals.",
    licenseNote: "TomTom Maps SDK for JavaScript. Map data © TomTom and © OpenStreetMap contributors.",
    requiresKey: true,
    keySignupUrl: "https://developer.tomtom.com/maps-api/register",
    styleId: "streetDark",
    swatch: ["#252b30", "#3a4149", "#6b747c"],
  },
  {
    id: "tomtom-mono-light",
    label: "Monochrome — light",
    vendor: "TomTom",
    description:
      "Greyscale map with no colour coding. Quietest option — good for dense pages where the listings are what matter.",
    licenseNote: "TomTom Maps SDK for JavaScript. Map data © TomTom and © OpenStreetMap contributors.",
    requiresKey: true,
    keySignupUrl: "https://developer.tomtom.com/maps-api/register",
    styleId: "monoLight",
    swatch: ["#ffffff", "#e6e6e6", "#9a9a9a"],
  },
  {
    id: "tomtom-mono-dark",
    label: "Monochrome — dark",
    vendor: "TomTom",
    description: "Greyscale map in dark colours. The quietest option for the logged-in portals at night.",
    licenseNote: "TomTom Maps SDK for JavaScript. Map data © TomTom and © OpenStreetMap contributors.",
    requiresKey: true,
    keySignupUrl: "https://developer.tomtom.com/maps-api/register",
    styleId: "monoDark",
    swatch: ["#1b1f23", "#333a41", "#79838c"],
  },
  {
    id: "tomtom-street-satellite",
    label: "Satellite",
    vendor: "TomTom",
    description: "TomTom satellite imagery with the street labels on top. Useful for land use and building context.",
    licenseNote: "TomTom Maps SDK for JavaScript. Imagery © TomTom.",
    requiresKey: true,
    keySignupUrl: "https://developer.tomtom.com/maps-api/register",
    styleId: "streetSatellite",
    swatch: ["#3b4a3a", "#6b7a5f", "#a8b39a"],
  },
  {
    id: "tomtom-street-light-driving",
    label: "Street — light (driving)",
    vendor: "TomTom",
    description: "Street map tuned for driving: bigger roads, stronger route colours.",
    licenseNote: "TomTom Maps SDK for JavaScript. Map data © TomTom and © OpenStreetMap contributors.",
    requiresKey: true,
    keySignupUrl: "https://developer.tomtom.com/maps-api/register",
    styleId: "streetLightDriving",
    swatch: ["#f4f2ee", "#d6d2ca", "#8f8f8f"],
  },
  {
    id: "tomtom-street-dark-driving",
    label: "Street — dark (driving)",
    vendor: "TomTom",
    description: "Driving view in dark colours, for the agent portal at night.",
    licenseNote: "TomTom Maps SDK for JavaScript. Map data © TomTom and © OpenStreetMap contributors.",
    requiresKey: true,
    keySignupUrl: "https://developer.tomtom.com/maps-api/register",
    styleId: "streetDarkDriving",
    swatch: ["#232a30", "#38404a", "#737d87"],
  },
];

export const MAP_PROVIDER_IDS = MAP_PROVIDERS.map((p) => p.id);

export const DEFAULT_MAP_PROVIDER: MapProviderId = "tomtom-street-satellite";

export function getMapProvider(id: string | null | undefined): MapProvider | null {
  return MAP_PROVIDERS.find((p) => p.id === id) ?? null;
}

/** Settings keys managed by the Maps group (rendered/validated specially) */
export const MAP_SETTING_KEYS = ["mapProvider", "mapProviderApiKey"] as const;

export type ResolvedMapStyle = {
  /** the provider (and with it the TomTom style) every map on the site loads */
  providerId: MapProviderId;
  /** the TomTom style id the SDK is initialised with */
  styleId: TomTomStyleId;
  /** true when the requested provider could not be used and a fallback was applied */
  fallbackUsed: boolean;
  /**
   * true when a TomTom API key is saved server-side. Only the boolean travels to
   * the browser — the key itself is injected by the server-side proxy.
   */
  hasApiKey: boolean;
  /** human-readable reason shown to admins (also written to console) */
  warning?: string;
};

/**
 * Turn the admin's map settings into what the client needs.
 * Pure function — safe on both server and client. Never throws: an unknown or
 * legacy provider value (the old OpenFreeMap / OSM / MapTiler ids) resolves to
 * the default TomTom style.
 */
export function resolveMapStyle(
  providerValue: string | null | undefined,
  apiKey: string | null | undefined,
): ResolvedMapStyle {
  const key = (apiKey ?? "").trim();
  const provider = getMapProvider(providerValue);
  if (!provider) {
    const fallback = getMapProvider(DEFAULT_MAP_PROVIDER)!;
    return {
      providerId: fallback.id,
      styleId: fallback.styleId,
      fallbackUsed: true,
      hasApiKey: key.length > 0,
      warning: `Unknown map provider "${providerValue ?? ""}" — using the default TomTom style.`,
    };
  }

  return {
    providerId: provider.id,
    styleId: provider.styleId,
    fallbackUsed: false,
    hasApiKey: key.length > 0,
  };
}
