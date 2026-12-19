/* eslint-disable max-lines -- single map shell owns style lifecycle, traffic and POI overlays */
"use client";

import { useEffect, useRef, useState } from "react";
import { useMapStyle } from "@/components/map/map-style-context";
import { MARKER_KIND_STYLE } from "@/components/map/marker-kinds";
import { TRAFFIC_BUCKETS, isTrafficBucket, type TrafficBucket } from "@/lib/map/traffic-buckets";
import type { TrafficFeedResponse } from "@/lib/map/traffic-types";
import type { PoiFeed, PoiGroupId, PoiItem } from "@/lib/map/tomtom/poi-feed";
import { TRAFFIC_GLOW_LAYER_ID, TRAFFIC_LINE_LAYER_ID, TRAFFIC_SOURCE_ID, drawTrafficLines } from "./traffic-layer";

export type MapMarker = {
  lat: number;
  lng: number;
  label?: string;
  price?: string;
  href?: string;
  kind?: "property" | "area" | "transit" | "education" | "shopping" | "healthcare" | "groceries" | "parks" | "fnb" | "bank" | "gas";
  /** POI pins are small icon chips; distance appears on hover. */
  poi?: boolean;
};

type MapViewProps = {
  markers?: MapMarker[];
  center?: [number, number];
  zoom?: number;
  height?: number | string;
  className?: string;
  fitMarkers?: boolean;
  /** draw a translucent radius circle around this point */
  radiusKm?: number;
  radiusCenter?: [number, number];
  /**
   * A small map (chat blocks): no scale bar, tighter fit, and price pins that
   * would overlap shrink to dots (their price stays in the popup).
   */
  compact?: boolean;
  /**
   * Show traffic lines from the platform's shared traffic feed. Off by default:
   * the extra data is only worth it where the page is about the roads.
   */
  traffic?: boolean;
};

const TOMTOM_PROXY_PATH = "/api/map/tomtom";
const TRAFFIC_FEED_PATH = "/api/map/traffic";
const TRAFFIC_REFRESH_MS = 10 * 60 * 1000;
const DEFAULT_CENTER: [number, number] = [101.6869, 3.139];
const POI_FEED_PATH = "/api/map/poi";
const POI_LABELS: Record<PoiGroupId, string> = {
  transit: "Transit",
  groceries: "Groceries",
  shopping: "Shopping Mall",
  schools: "Schools",
  healthcare: "Healthcare",
  parks: "Parks",
  fnb: "F&B",
  bank: "Bank / ATM",
  gas: "Gas Stations",
};

type TrafficDebugBridge = {
  getSourceData: () => Promise<unknown | null>;
  getLayerIds: () => string[];
  getSourceIds: () => string[];
  getFeed: () => TrafficFeedResponse | null;
  isLoaded: () => boolean;
  getRenderedFeatureCount: () => number;
};

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (character) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  })[character] ?? character);
}

function ageLabel(iso: string | null): string {
  if (!iso) return "no data";
  const minutes = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60000));
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes} min ago`;
  return `${Math.floor(minutes / 60)} h ago`;
}

function trafficStatus(feed: TrafficFeedResponse | null): string {
  if (!feed) return "Loading traffic…";
  if (feed.refreshing) return "Refreshing shared feed…";
  if (feed.source === "history") return `Stored history · ${ageLabel(feed.fetchedAt)}`;
  if (feed.source === "empty" && !feed.hasData) return feed.note ?? "No traffic records yet";
  if (feed.stale) return `Last shared result · ${ageLabel(feed.fetchedAt)}`;
  if (feed.source === "live") return "Live API result · just now";
  return `Shared feed · ${ageLabel(feed.fetchedAt)}`;
}

/**
 * Pin text that would overlap a pin placed before it is hidden (dot only) and the dot goes under the
 * priced pins; placed again after every move.
 */
function declutterPins(pins: { element: HTMLElement; label: HTMLElement }[]) {
  const placed: DOMRect[] = [];
  for (const pin of pins) {
    pin.label.style.display = "";
    const box = pin.element.getBoundingClientRect();
    const overlaps = placed.some((other) => box.left < other.right + 2 && box.right > other.left - 2 && box.top < other.bottom + 2 && box.bottom > other.top - 2);
    pin.label.style.display = overlaps ? "none" : "";
    pin.element.style.zIndex = overlaps ? "0" : "1";
    if (!overlaps) placed.push(box);
  }
}

function circlePolygon(lng: number, lat: number, radiusKm: number, points = 64): [number, number][] {
  const coords: [number, number][] = [];
  const distanceX = radiusKm / (111.32 * Math.cos((lat * Math.PI) / 180));
  const distanceY = radiusKm / 110.574;
  for (let i = 0; i < points; i++) {
    const theta = (2 * Math.PI * i) / points;
    coords.push([lng + distanceX * Math.cos(theta), lat + distanceY * Math.sin(theta)]);
  }
  coords.push(coords[0]);
  return coords;
}

/**
 * The map is rendered by the TomTom Maps SDK (`@tomtom-org/maps-sdk/map`).
 * The SDK owns the basemap, vector tiles and attribution. MapLibre appears only
 * as the SDK's map instance, used for DOM pins, the radius circle, controls and
 * our backend-sourced traffic lines.
 *
 * The API key never reaches the browser: the SDK runs in proxy-credentials mode
 * against our own `/api/map/tomtom` route, which injects the key server-side.
 */
export default function MapView({
  markers = [],
  center,
  zoom = 12,
  height = 420,
  className,
  fitMarkers = true,
  radiusKm,
  radiusCenter,
  compact = false,
  traffic = false,
}: MapViewProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<import("@tomtom-org/maps-sdk/map").TomTomMap | null>(null);
  const feedRef = useRef<TrafficFeedResponse | null>(null);
  const maplibreRef = useRef<typeof import("maplibre-gl") | null>(null);
  const markersKey = JSON.stringify(markers);
  const mapStyle = useMapStyle();
  const styleKey = mapStyle.styleId;
  const [failed, setFailed] = useState(false);
  const [bucket, setBucket] = useState<TrafficBucket>("NOW");
  const [feed, setFeed] = useState<TrafficFeedResponse | null>(null);
  const [trafficVisible, setTrafficVisible] = useState(false);
  const [poiVisible, setPoiVisible] = useState(false);
  const [poiFeed, setPoiFeed] = useState<PoiFeed | null>(null);
  const [hiddenPois, setHiddenPois] = useState<PoiGroupId[]>([]);
  // UI toggles must not recreate the map: the init closure reads this ref instead.
  const trafficOnRef = useRef(traffic);
  trafficOnRef.current = traffic;
  const poiRetryAfterRef = useRef(0);

  const markerList = JSON.parse(markersKey) as MapMarker[];
  const trafficPoint: [number, number] = center ?? (markerList[0] ? [markerList[0].lng, markerList[0].lat] : DEFAULT_CENTER);
  const trafficPointKey = `${trafficPoint[0].toFixed(4)},${trafficPoint[1].toFixed(4)}`;

  useEffect(() => {
    let map: import("@tomtom-org/maps-sdk/map").TomTomMap | null = null;
    let cancelled = false;
    let unsubscribeTrafficStyle: (() => void) | null = null;

    (async () => {
      const maplibregl = await import("maplibre-gl");
      maplibreRef.current = maplibregl;
      // Turbopack cannot bundle maplibre's inline worker — serve it from /public.
      // Setting it first also stops the SDK from registering a second worker.
      maplibregl.setWorkerUrl("/maplibre-gl-worker.mjs");
      const { TomTomMap } = await import("@tomtom-org/maps-sdk/map");
      if (cancelled || !containerRef.current) return;

      const startCenter = center ?? (markerList[0] ? [markerList[0].lng, markerList[0].lat] : DEFAULT_CENTER);

      try {
        map = new TomTomMap({
          // No key in the browser: the SDK talks to our proxy, which injects it server-side.
          commonBaseURL: `${window.location.origin}${TOMTOM_PROXY_PATH}`,
          // Traffic is drawn from our shared feed as a GeoJSON layer, not TomTom's
          // tile modules: one API result serves every visitor in the TTL window.
          style: { type: "standard", id: mapStyle.styleId, include: [] },
          mapLibre: {
            container: containerRef.current,
            center: startCenter,
            zoom,
          },
        });
        mapRef.current = map;
      } catch (error) {
        console.error("[MapView] TomTom map failed to start:", error);
        if (!cancelled) setFailed(true);
        return;
      }

      const libreMap = map.mapLibreMap;
      const redrawTraffic = () => {
        if (!cancelled) drawTrafficLines(libreMap, feedRef.current);
      };

      // Read-only bridge for automated browser integration tests: it exposes
      // the real MapLibre source/layer state, not just the API response.
      const debugWindow = window as typeof window & { __propertyzentraMapDebug?: TrafficDebugBridge };
      debugWindow.__propertyzentraMapDebug = {
        getSourceData: async () => {
          const source = libreMap.getSource(TRAFFIC_SOURCE_ID) as import("maplibre-gl").GeoJSONSource | undefined;
          return source ? await source.getData() : null;
        },
        getLayerIds: () => [TRAFFIC_GLOW_LAYER_ID, TRAFFIC_LINE_LAYER_ID].filter((id) => Boolean(libreMap.getLayer(id))),
        getSourceIds: () => Object.keys(libreMap.getStyle()?.sources ?? {}),
        getFeed: () => feedRef.current,
        isLoaded: () => libreMap.loaded(),
        getRenderedFeatureCount: () => {
          try {
            return libreMap.queryRenderedFeatures({ layers: [TRAFFIC_LINE_LAYER_ID] }).length;
          } catch {
            return 0;
          }
        },
      };

      if (trafficOnRef.current) {
        // TomTom owns style reloads. Reattach the feed layer after its own
        // style-change lifecycle, not only on MapLibre's style.load event.
        unsubscribeTrafficStyle = map.addStyleChangeHandler({ onStyleChanged: redrawTraffic });
        if (map.mapReady) redrawTraffic();
        libreMap.once("load", redrawTraffic);
        libreMap.once("idle", redrawTraffic);
      }

      // A missing API key or a TomTom outage fails the style load — show a
      // readable message instead of an empty grey rectangle. A single failed
      // tile keeps the map and is only logged.
      map.addErrorHandler((error) => {
        console.warn("[MapView] TomTom map error:", error.code, error.message);
        if (!cancelled && !error.sourceId) setFailed(true);
      });

      libreMap.on("error", (event) => {
        console.warn("[MapView] tile/style error:", event?.error?.message ?? event);
      });

      // The dropdown owns the top-right corner, so navigation moves to the
      // bottom-right on traffic maps.
      libreMap.addControl(
        new maplibregl.NavigationControl({ showCompass: false }),
        traffic ? "bottom-right" : compact ? "bottom-left" : "top-right",
      );
      if (!compact) libreMap.addControl(new maplibregl.ScaleControl({ unit: "metric" }), "bottom-left");

      // The radius circle and traffic lines are map layers, so they can only
      // exist once the style is loaded — and must be redrawn if it reloads.
      libreMap.on("style.load", () => {
        if (cancelled || !map) return;
        redrawTraffic();
        if (!radiusKm || !radiusCenter) return;
        if (libreMap.getSource("radius-circle")) return;
        const ring = circlePolygon(radiusCenter[1], radiusCenter[0], radiusKm);
        libreMap.addSource("radius-circle", {
          type: "geojson",
          data: { type: "Feature", geometry: { type: "Polygon", coordinates: [ring] }, properties: {} },
        });
        libreMap.addLayer({
          id: "radius-fill",
          type: "fill",
          source: "radius-circle",
          paint: { "fill-color": "#A88B63", "fill-opacity": 0.12 },
        });
        libreMap.addLayer({
          id: "radius-line",
          type: "line",
          source: "radius-circle",
          paint: { "line-color": "#A88B63", "line-width": 1.5, "line-opacity": 0.7 },
        });
      });

      // DOM pins are not part of the style, so they can be placed right away
      // and they survive every later style change.
      const pins: { element: HTMLElement; label: HTMLElement }[] = [];
      const bounds = new maplibregl.LngLatBounds();
      for (const marker of markerList) {
        const style = MARKER_KIND_STYLE[marker.kind ?? "property"];
        const pinButton = document.createElement("button");
        pinButton.setAttribute("aria-label", marker.label || "map marker");
        pinButton.style.cssText = "cursor:pointer;border:none;background:transparent;padding:0;";
        const pinText = marker.price ?? (marker.label && marker.kind === "area" ? marker.label : "");
        const safePinText = escapeHtml(pinText);
        const safeLabel = escapeHtml(marker.label ?? "");
        const safePrice = escapeHtml(marker.price ?? "");
        const safeHref = escapeHtml(marker.href ?? "");
        pinButton.innerHTML = `
          <div style="display:flex;align-items:center;gap:0;">
            <div style="display:flex;align-items:center;min-height:26px;padding:0 8px;border-radius:13px;background:${style.color};color:#fff;font:600 11px/1 var(--font-geist-sans),sans-serif;box-shadow:0 2px 6px rgba(37,43,48,.35);white-space:nowrap;">
              ${style.glyph ? `<span style="display:inline-flex;width:15px;height:15px;border-radius:50%;background:rgba(255,255,255,.25);align-items:center;justify-content:center;font-size:9px;">${style.glyph}</span>` : `<span style="display:inline-block;width:7px;height:7px;border-radius:50%;background:#fff;"></span>`}
              ${safePinText ? `<span data-pin-label style="margin-left:5px;">${safePinText}</span>` : ""}
            </div>
          </div>`;
        const label = pinButton.querySelector<HTMLElement>("[data-pin-label]");
        if (label) pins.push({ element: pinButton, label });
        const pin = new maplibregl.Marker({ element: pinButton, anchor: "center" })
          .setLngLat([marker.lng, marker.lat]);
        if (marker.label) {
          const popup = new maplibregl.Popup({ offset: 14, closeButton: false, maxWidth: "240px" }).setHTML(`
            <div style="padding:10px 12px;font-family:var(--font-geist-sans),sans-serif;">
              <div style="font-size:13px;font-weight:600;color:#252B30;line-height:1.35;">${safeLabel}</div>
              ${marker.price ? `<div style="margin-top:3px;font-size:12px;color:#A88B63;font-weight:600;">${safePrice}</div>` : ""}
              ${marker.href ? `<a href="${safeHref}" style="display:inline-block;margin-top:6px;font-size:11px;font-weight:600;color:#fff;background:#252B30;padding:5px 10px;border-radius:6px;text-decoration:none;">View details</a>` : ""}
            </div>`);
          pin.setPopup(popup);
        }
        pin.addTo(libreMap);
        bounds.extend([marker.lng, marker.lat]);
      }
      if (fitMarkers && markerList.length > 1) {
        libreMap.fitBounds(bounds, { padding: compact ? 28 : 48, maxZoom: 15, duration: 0 });
      }
      if (compact && pins.length > 1) {
        // Pin overlap is measured from the rendered size, so it can only be
        // judged once the map has drawn at least once.
        const place = () => declutterPins(pins);
        libreMap.once("idle", place);
        libreMap.on("moveend", place);
      }
    })();

    return () => {
      cancelled = true;
      unsubscribeTrafficStyle?.();
      const debugWindow = window as typeof window & { __propertyzentraMapDebug?: TrafficDebugBridge };
      if (debugWindow.__propertyzentraMapDebug) delete debugWindow.__propertyzentraMapDebug;
      mapRef.current = null;
      if (map) map.mapLibreMap.remove();
    };
  }, [markersKey, styleKey, compact]);

  // Traffic demand: initial load, bucket change, visible-tab resume, and a
  // 10-minute interval while this map is open. No map, no calls; no calls when
  // the tab is hidden. The server decides whether the shared cache is stale.
  useEffect(() => {
    if (!traffic || !trafficVisible) {
      feedRef.current = null;
      setFeed(null);
      drawTrafficLines(mapRef.current?.mapLibreMap ?? null, null);
      return;
    }
    let cancelled = false;
    let loading = false;
    const controller = new AbortController();

    async function load() {
      if (loading) return;
      loading = true;
      try {
        const query = new URLSearchParams({
          lat: trafficPoint[1].toFixed(5),
          lng: trafficPoint[0].toFixed(5),
          bucket,
        });
        const res = await fetch(`${TRAFFIC_FEED_PATH}?${query.toString()}`, {
          signal: controller.signal,
          cache: "no-store",
        });
        if (!res.ok) throw new Error(`Traffic feed ${res.status}`);
        const next = (await res.json()) as TrafficFeedResponse;
        if (cancelled) return;
        feedRef.current = next;
        setFeed(next);
        drawTrafficLines(mapRef.current?.mapLibreMap ?? null, next);
      } catch (error) {
        if (cancelled || (error instanceof DOMException && error.name === "AbortError")) return;
        const failedFeed: TrafficFeedResponse = {
          bucket,
          fetchedAt: null,
          source: "empty",
          stale: false,
          refreshing: false,
          hasData: false,
          note: "Traffic data could not be loaded. It will retry automatically.",
          lines: [],
          caveat: "Traffic data comes from TomTom probe measurements of speed and travel time.",
        };
        feedRef.current = failedFeed;
        setFeed(failedFeed);
        drawTrafficLines(mapRef.current?.mapLibreMap ?? null, failedFeed);
      } finally {
        loading = false;
      }
    }

    void load();
    const timer = bucket === "NOW" ? window.setInterval(() => {
      if (document.visibilityState === "visible") void load();
    }, TRAFFIC_REFRESH_MS + Math.floor(Math.random() * 30_000)) : null;
    const onVisible = () => {
      if (document.visibilityState === "visible") void load();
    };
    document.addEventListener("visibilitychange", onVisible);

    return () => {
      cancelled = true;
      controller.abort();
      if (timer != null) window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [traffic, trafficVisible, bucket, trafficPointKey]);

  useEffect(() => {
    if (!poiVisible) {
      setPoiFeed(null);
      return;
    }
    const now = Date.now();
    if (poiRetryAfterRef.current > now) {
      setPoiFeed({ point: { lat: trafficPoint[1], lng: trafficPoint[0] }, pois: [], fetchedAt: new Date(0).toISOString(), fromCache: false, source: "empty" });
      return;
    }
    let cancelled = false;
    const controller = new AbortController();
    const query = new URLSearchParams({
      lat: trafficPoint[1].toFixed(5),
      lng: trafficPoint[0].toFixed(5),
    });
    fetch(`${POI_FEED_PATH}?${query.toString()}`, { signal: controller.signal, cache: "no-store" })
      .then((res) => {
        if (!res.ok) throw new Error(`POI feed ${res.status}`);
        return res.json() as Promise<PoiFeed>;
      })
      .then((next) => {
        if (!cancelled) setPoiFeed(next);
      })
      .catch(() => {
        poiRetryAfterRef.current = Date.now() + 60_000;
        if (!cancelled) setPoiFeed({ point: { lat: trafficPoint[1], lng: trafficPoint[0] }, pois: [], fetchedAt: new Date(0).toISOString(), fromCache: false, source: "empty" });
      });
    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [poiVisible, trafficPointKey, trafficPoint[0], trafficPoint[1]]);

  function showPoiPopup(poi: PoiItem) {
    const maplibregl = maplibreRef.current;
    const map = mapRef.current?.mapLibreMap;
    if (!maplibregl || !map) return;
    map.flyTo({ center: [poi.lng, poi.lat], zoom: Math.max(map.getZoom(), 15), duration: 600 });
    new maplibregl.Popup({ offset: 12, closeButton: false, maxWidth: "220px" })
      .setLngLat([poi.lng, poi.lat])
      .setHTML(
        `<div style="padding:8px 10px;font:500 11px/1.4 var(--font-geist-sans),sans-serif;"><strong>${escapeHtml(poi.label)}</strong><br><span style="color:#A88B63;">${poi.distanceKm.toFixed(1)} km from property</span></div>`,
      )
      .addTo(map);
  }

  return (
    <div className={className} style={{ height: typeof height === "number" ? `${height}px` : height, width: "100%", position: "relative" }}>
      <div
        ref={containerRef}
        style={{ height: "100%", width: "100%" }}
        aria-label="Interactive map"
        role="application"
      />
      <div className="absolute right-3 top-3 z-10 flex max-w-[min(320px,calc(100%-1.5rem))] flex-col items-end gap-1">
        {(traffic || poiVisible) ? (
          <div className="flex items-center gap-1">
            {traffic ? (
              <button
                type="button"
                aria-label={trafficVisible ? "Hide traffic" : "Show traffic"}
                aria-pressed={trafficVisible}
                title={trafficVisible ? "Hide traffic" : "Show traffic"}
                onClick={() => {
                  setTrafficVisible((current) => {
                    if (current) {
                      drawTrafficLines(mapRef.current?.mapLibreMap ?? null, null);
                    } else {
                      drawTrafficLines(mapRef.current?.mapLibreMap ?? null, feedRef.current);
                    }
                    return !current;
                  });
                }}
                className={`flex h-8 w-8 items-center justify-center rounded-lg border bg-background/95 shadow-sm backdrop-blur ${trafficVisible ? "border-[#A88B63] text-[#8B6F4E]" : "border-border/80 text-foreground"}`}
              >
                <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
                  <rect x="5" y="1.5" width="6" height="13" rx="3" fill="none" stroke="currentColor" strokeWidth="1.3" />
                  <circle cx="8" cy="4.3" r="1.2" fill={trafficVisible ? "#ef4444" : "currentColor"} />
                  <circle cx="8" cy="8" r="1.2" fill={trafficVisible ? "#eab308" : "currentColor"} />
                  <circle cx="8" cy="11.7" r="1.2" fill={trafficVisible ? "#22c55e" : "currentColor"} />
                </svg>
              </button>
            ) : null}
            <button
              type="button"
              aria-label={poiVisible ? "Hide nearby places" : "Show nearby places"}
              aria-pressed={poiVisible}
              title={poiVisible ? "Hide nearby places" : "Show nearby places"}
              onClick={() => setPoiVisible((current) => !current)}
              className={`flex h-8 w-8 items-center justify-center rounded-lg border bg-background/95 shadow-sm backdrop-blur ${poiVisible ? "border-[#A88B63] text-[#8B6F4E]" : "border-border/80 text-foreground"}`}
            >
              <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
                <path d="M8 14s4.5-4.3 4.5-8A4.5 4.5 0 0 0 3.5 6C3.5 9.7 8 14 8 14Z" fill="none" stroke="currentColor" strokeWidth="1.3" />
                <circle cx="8" cy="6" r="1.6" fill="currentColor" />
              </svg>
            </button>
          </div>
        ) : null}
        {trafficVisible ? (
          <>
            <label className="rounded-lg border border-border/80 bg-background/95 px-2.5 py-1.5 shadow-sm backdrop-blur">
              <span className="sr-only">Traffic period</span>
              <select
                value={bucket}
                onChange={(event) => {
                  const value = event.target.value;
                  if (isTrafficBucket(value)) setBucket(value);
                }}
                title={TRAFFIC_BUCKETS.find((option) => option.value === bucket)?.description}
                className="w-full max-w-[300px] bg-transparent text-[11px] font-medium leading-tight text-foreground outline-none"
              >
                {TRAFFIC_BUCKETS.map((option) => (
                  <option key={option.value} value={option.value} title={`${option.label} — ${option.description}`}>
                    {option.label} — {option.description}
                  </option>
                ))}
              </select>
            </label>
            {feed ? (
              <div
                className="max-w-full rounded-md border border-border/60 bg-background/90 px-2 py-1 text-[10px] leading-snug text-muted-foreground shadow-sm backdrop-blur"
                title={feed.note ?? feed.caveat}
              >
                {trafficStatus(feed)}
              </div>
            ) : null}
          </>
        ) : null}
        {poiVisible ? (
          <div className="flex max-h-[320px] w-[260px] flex-col rounded-lg border border-border/80 bg-background/95 p-2 shadow-sm backdrop-blur">
            <div className="mb-1 flex items-center justify-between text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
              <span>Nearby places</span>
              {poiFeed ? <span className="font-normal normal-case">{poiFeed.pois.length} found</span> : null}
            </div>
            <div className="grid grid-cols-2 gap-x-2 gap-y-1 border-b border-border/60 pb-2">
              {(Object.keys(POI_LABELS) as PoiGroupId[]).map((group) => (
                <label key={group} className="flex items-center gap-1 text-[10px] leading-tight text-foreground">
                  <input
                    type="checkbox"
                    checked={!hiddenPois.includes(group)}
                    onChange={() => setHiddenPois((current) => current.includes(group) ? current.filter((item) => item !== group) : [...current, group])}
                    className="h-3 w-3 accent-[#A88B63]"
                  />
                  {POI_LABELS[group]}
                </label>
              ))}
            </div>
            <div className="mt-1 min-h-0 flex-1 overflow-y-auto">
              {!poiFeed ? <div className="py-2 text-[10px] text-muted-foreground">Loading nearby places…</div> : null}
              {poiFeed && poiFeed.pois.length === 0 ? <div className="py-2 text-[10px] text-muted-foreground">No nearby places recorded yet.</div> : null}
              {poiFeed?.pois
                .filter((poi) => !hiddenPois.includes(poi.group))
                .sort((a, b) => a.distanceKm - b.distanceKm)
                .map((poi) => (
                  <button
                    key={poi.id}
                    type="button"
                    data-poi-row
                    onClick={() => showPoiPopup(poi)}
                    className="flex w-full items-center justify-between gap-2 rounded px-1.5 py-1 text-left text-[10px] leading-tight text-foreground hover:bg-muted"
                    title={`${poi.label} — ${poi.distanceKm.toFixed(1)} km from property. Click to locate.`}
                  >
                    <span className="min-w-0 truncate">{poi.label}</span>
                    <span className="shrink-0 text-muted-foreground">{poi.distanceKm.toFixed(1)} km</span>
                  </button>
                ))}
            </div>
          </div>
        ) : null}
      </div>
      {failed ? (
        <div
          className="absolute inset-0 flex items-center justify-center bg-muted/90 p-4 text-center text-sm text-muted-foreground"
          role="status"
        >
          The map could not be loaded right now. Please try again shortly.
        </div>
      ) : null}
    </div>
  );
}
