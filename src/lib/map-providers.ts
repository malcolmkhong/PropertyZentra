/**
 * Map tiles provider registry — single source of truth for the admin settings
 * dropdown, the API validation and the map runtime.
 *
 * Every entry is a real, working provider. `resolveMapStyle` converts a saved
 * setting into a concrete MapLibre style (style URL or inline style spec) and
 * falls back gracefully when a provider cannot be used (missing API key,
 * invalid custom URL, unknown legacy value).
 */

export type MapProviderId =
  | "openfreemap-positron"
  | "openfreemap-liberty"
  | "openfreemap-bright"
  | "osm-raster"
  | "maptiler-streets"
  | "custom";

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
  /** true → a MapLibre style JSON URL (mapCustomStyleUrl) must be saved */
  needsCustomUrl: boolean;
  /** 3 preview colours rendered as swatch dots in the dropdown */
  swatch: [string, string, string];
};

export const MAP_PROVIDERS: MapProvider[] = [
  {
    id: "openfreemap-positron",
    label: "Positron — light minimal",
    vendor: "OpenFreeMap",
    description:
      "Light grey and white cartography. The current site default — quiet basemap that keeps bronze accents readable.",
    licenseNote: "Free, no API key, no rate limits. © OpenStreetMap contributors data.",
    requiresKey: false,
    needsCustomUrl: false,
    swatch: ["#f5f3f0", "#d9d6d2", "#9e9e9e"],
  },
  {
    id: "openfreemap-liberty",
    label: "Liberty — detailed colour",
    vendor: "OpenFreeMap",
    description:
      "Colourful detailed style with green parks, blue water and highlighted roads. Better for area maps where land use matters.",
    licenseNote: "Free, no API key, no rate limits. © OpenStreetMap contributors data.",
    requiresKey: false,
    needsCustomUrl: false,
    swatch: ["#aad3df", "#f7e9b8", "#8fca6a"],
  },
  {
    id: "openfreemap-bright",
    label: "Bright — vibrant pastel",
    vendor: "OpenFreeMap",
    description:
      "Vibrant pastel style with strong POI markers. Renders busier — suits small hero maps more than data views.",
    licenseNote: "Free, no API key, no rate limits. © OpenStreetMap contributors data.",
    requiresKey: false,
    needsCustomUrl: false,
    swatch: ["#ffe066", "#a5d8ff", "#ffd7b1"],
  },
  {
    id: "osm-raster",
    label: "OSM Classic — raster tiles",
    vendor: "OpenStreetMap",
    description:
      "The classic osm.org raster tiles. Recognisable but bitmap-based: no vector crispness when zooming.",
    licenseNote:
      "Free but heavily rate-limited — the OSM tile usage policy discourages production-scale use. Keep for staging only.",
    requiresKey: false,
    needsCustomUrl: false,
    swatch: ["#f2efe9", "#cdebb0", "#d0d0d0"],
  },
  {
    id: "maptiler-streets",
    label: "Streets v2 — requires API key",
    vendor: "MapTiler",
    description:
      "MapTiler's vector street map with Malaysian locality labels. Requires a free API key from cloud.maptiler.com.",
    licenseNote:
      "Free tier up to 100k tile loads/month, requires an API key and attribution. Saved in mapProviderApiKey.",
    requiresKey: true,
    keySignupUrl: "https://cloud.maptiler.com/maps/",
    needsCustomUrl: false,
    swatch: ["#a1d99b", "#fdd0a2", "#6baed6"],
  },
  {
    id: "custom",
    label: "Custom style URL — advanced",
    vendor: "Self-hosted / any vendor",
    description:
      "Point the maps at any MapLibre style JSON you host (self-hosted tiles, Stadia, protomaps, a branded style...).",
    licenseNote:
      "You are responsible for the licence and attribution of the custom style. Saved in mapCustomStyleUrl.",
    requiresKey: false,
    needsCustomUrl: true,
    swatch: ["#e5e5e5", "#a3a3a3", "#404040"],
  },
];

export const MAP_PROVIDER_IDS = MAP_PROVIDERS.map((p) => p.id);

export const DEFAULT_MAP_PROVIDER: MapProviderId = "openfreemap-positron";

export function getMapProvider(id: string | null | undefined): MapProvider | null {
  return MAP_PROVIDERS.find((p) => p.id === id) ?? null;
}

/** Settings keys managed by the Maps group (rendered/validated specially) */
export const MAP_SETTING_KEYS = ["mapProvider", "mapProviderApiKey", "mapCustomStyleUrl"] as const;

/** Keys that are managed by the provider field and must not render as plain inputs */
export const MAP_AUX_SETTING_KEYS = new Set(["mapProviderApiKey", "mapCustomStyleUrl"]);

export type ResolvedMapStyle = {
  /** MapLibre style — either a style JSON URL or an inline StyleSpecification object */
  style: string | Record<string, unknown>;
  providerId: MapProviderId;
  /** true when the requested provider could not be used and a fallback was applied */
  fallbackUsed: boolean;
  /** human-readable reason shown to admins (also written to console) */
  warning?: string;
};

const POSITRON_URL = "https://tiles.openfreemap.org/styles/positron";

const OSM_RASTER_STYLE = {
  version: 8,
  sources: {
    osm: {
      type: "raster",
      tiles: ["https://tile.openstreetmap.org/{z}/{x}/{y}.png"],
      tileSize: 256,
      maxzoom: 19,
      attribution: "© OpenStreetMap contributors",
    },
  },
  layers: [{ id: "osm", type: "raster", source: "osm" }],
} as const;

function fallback(reason: string): ResolvedMapStyle {
  return {
    style: POSITRON_URL,
    providerId: DEFAULT_MAP_PROVIDER,
    fallbackUsed: true,
    warning: reason,
  };
}

/**
 * Convert the three saved map settings into a concrete MapLibre style.
 * Pure function — safe on both server and client. Never throws: any unusable
 * configuration resolves to the Positron default with a warning attached.
 */
export function resolveMapStyle(
  providerValue: string | null | undefined,
  apiKey: string | null | undefined,
  customUrl: string | null | undefined,
): ResolvedMapStyle {
  const provider = getMapProvider(providerValue);

  // Unknown / legacy value (e.g. pre-dropdown "openfreemap") → silent default
  if (!provider) return { style: POSITRON_URL, providerId: DEFAULT_MAP_PROVIDER, fallbackUsed: false };

  if (provider.requiresKey) {
    const key = (apiKey ?? "").trim();
    if (!key) {
      return fallback(
        `${provider.vendor} requires an API key. Save one in Admin → Settings → Maps to enable it; using Positron until then.`,
      );
    }
    if (provider.id === "maptiler-streets") {
      return {
        style: `https://api.maptiler.com/maps/streets-v2/style.json?key=${encodeURIComponent(key)}`,
        providerId: provider.id,
        fallbackUsed: false,
      };
    }
  }

  if (provider.needsCustomUrl) {
    const url = (customUrl ?? "").trim();
    if (!/^https:\/\/\S+/i.test(url) || url.length > 500) {
      return fallback(
        "Custom style URL must be a https MapLibre style JSON URL (max 500 chars). Save one in Admin → Settings → Maps; using Positron until then.",
      );
    }
    return { style: url, providerId: "custom", fallbackUsed: false };
  }

  switch (provider.id) {
    case "openfreemap-liberty":
      return { style: "https://tiles.openfreemap.org/styles/liberty", providerId: provider.id, fallbackUsed: false };
    case "openfreemap-bright":
      return { style: "https://tiles.openfreemap.org/styles/bright", providerId: provider.id, fallbackUsed: false };
    case "osm-raster":
      return { style: OSM_RASTER_STYLE as unknown as Record<string, unknown>, providerId: provider.id, fallbackUsed: false };
    default:
      return { style: POSITRON_URL, providerId: DEFAULT_MAP_PROVIDER, fallbackUsed: false };
  }
}
