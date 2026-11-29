"use client";

import { useEffect, useRef } from "react";
import { useMapStyle } from "@/components/map/map-style-context";

export type MapMarker = {
  lat: number;
  lng: number;
  label?: string;
  price?: string;
  href?: string;
  kind?: "property" | "area" | "transit" | "education" | "shopping" | "healthcare" | "groceries" | "parks";
};

export type MapViewProps = {
  markers?: MapMarker[];
  center?: [number, number];
  zoom?: number;
  height?: number | string;
  className?: string;
  fitMarkers?: boolean;
  /** draw a translucent radius circle around this point */
  radiusKm?: number;
  radiusCenter?: [number, number];
  onMarkerClick?: (m: MapMarker) => void;
};

const KIND_STYLE: Record<NonNullable<MapMarker["kind"]>, { bg: string; glyph: string }> = {
  property: { bg: "#A88B63", glyph: "" },
  area: { bg: "#252B30", glyph: "" },
  transit: { bg: "#3C454D", glyph: "T" },
  education: { bg: "#6D747B", glyph: "E" },
  shopping: { bg: "#6D747B", glyph: "S" },
  healthcare: { bg: "#B42318", glyph: "H" },
  groceries: { bg: "#6D747B", glyph: "G" },
  parks: { bg: "#5D7B5A", glyph: "P" },
};

function circlePolygon(lng: number, lat: number, radiusKm: number, points = 64): [number, number][] {
  const coords: [number, number][] = [];
  const distanceX = radiusKm / (111.32 * Math.cos((lat * Math.PI) / 180));
  const distanceY = radiusKm / 110.574;
  for (let i = 0; i < points; i++) {
    const theta = (i / points) * (2 * Math.PI);
    coords.push([lng + distanceX * Math.cos(theta), lat + distanceY * Math.sin(theta)]);
  }
  coords.push(coords[0]);
  return coords;
}

/**
 * Vector/raster map via MapLibre GL. The basemap style comes from the platform
 * setting `mapProvider` (Admin → Settings → Maps), resolved server-side and
 * supplied through MapStyleProvider. Falls back to OpenFreeMap Positron.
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
  onMarkerClick,
}: MapViewProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const markersKey = JSON.stringify(markers);
  const mapStyle = useMapStyle();
  const styleKey = JSON.stringify(mapStyle.style);

  useEffect(() => {
    let map: import("maplibre-gl").Map | null = null;
    let cancelled = false;

    (async () => {
      const maplibregl = await import("maplibre-gl");
      // Turbopack cannot bundle maplibre's inline worker — serve it from /public
      maplibregl.setWorkerUrl("/maplibre-gl-worker.mjs");
      if (cancelled || !containerRef.current) return;

      const parsed: MapMarker[] = JSON.parse(markersKey);
      map = new maplibregl.Map({
        container: containerRef.current,
        style: mapStyle.style as import("maplibre-gl").StyleSpecification,
        center: center ?? (parsed[0] ? [parsed[0].lng, parsed[0].lat] : [101.6869, 3.139]),
        zoom,
        attributionControl: false,
      });
      map.on("error", (e) => {
        console.warn("[MapView] tile/style error:", e?.error?.message ?? e);
      });
      map.addControl(new maplibregl.NavigationControl({ showCompass: false }), "top-right");
      map.addControl(new maplibregl.ScaleControl({ unit: "metric" }), "bottom-left");
      map.addControl(new maplibregl.AttributionControl({ compact: true }), "bottom-right");

      map.on("load", () => {
        const m = map;
        if (!m || cancelled) return;


        if (radiusKm && radiusCenter) {
          const ring = circlePolygon(radiusCenter[1], radiusCenter[0], radiusKm);
          m.addSource("radius-circle", {
            type: "geojson",
            data: { type: "Feature", geometry: { type: "Polygon", coordinates: [ring] }, properties: {} },
          });
          m.addLayer({
            id: "radius-fill",
            type: "fill",
            source: "radius-circle",
            paint: { "fill-color": "#A88B63", "fill-opacity": 0.12 },
          });
          m.addLayer({
            id: "radius-line",
            type: "line",
            source: "radius-circle",
            paint: { "line-color": "#A88B63", "line-width": 1.5, "line-opacity": 0.7 },
          });
        }

        const bounds = new maplibregl.LngLatBounds();
        let has = false;
        for (const m of parsed) {
          const style = KIND_STYLE[m.kind ?? "property"];
          const el = document.createElement("button");
          el.setAttribute("aria-label", m.label || "map marker");
          el.style.cssText = "cursor:pointer;border:none;background:transparent;padding:0;";
          el.innerHTML = `
            <div style="display:flex;align-items:center;gap:0;">
              <div style="display:flex;align-items:center;min-height:26px;padding:0 8px;border-radius:13px;background:${style.bg};color:#fff;font:600 11px/1 var(--font-geist-sans),sans-serif;box-shadow:0 2px 6px rgba(37,43,48,.35);white-space:nowrap;">
                ${style.glyph ? `<span style="display:inline-flex;width:15px;height:15px;margin-right:5px;border-radius:50%;background:rgba(255,255,255,.25);align-items:center;justify-content:center;font-size:9px;">${style.glyph}</span>` : `<span style="display:inline-block;width:7px;height:7px;margin-right:5px;border-radius:50%;background:#fff;"></span>`}
                <span>${m.price ?? (m.label && m.kind === "area" ? m.label : "")}</span>
              </div>
            </div>`;
          const markerEl = new maplibregl.Marker({ element: el, anchor: "center" })
            .setLngLat([m.lng, m.lat]);
          if (m.label) {
            const popup = new maplibregl.Popup({ offset: 14, closeButton: false, maxWidth: "240px" }).setHTML(`
              <div style="padding:10px 12px;font-family:var(--font-geist-sans),sans-serif;">
                <div style="font-size:13px;font-weight:600;color:#252B30;line-height:1.35;">${m.label}</div>
                ${m.price ? `<div style="margin-top:3px;font-size:12px;color:#A88B63;font-weight:600;">${m.price}</div>` : ""}
                ${m.href ? `<a href="${m.href}" style="display:inline-block;margin-top:6px;font-size:11px;font-weight:600;color:#fff;background:#252B30;padding:5px 10px;border-radius:6px;text-decoration:none;">View details</a>` : ""}
              </div>`);
            markerEl.setPopup(popup);
          }
          el.addEventListener("click", () => { if (onMarkerClick) onMarkerClick(m); });
          markerEl.addTo(map!);
          bounds.extend([m.lng, m.lat]);
          has = true;
        }
        if (fitMarkers && has && parsed.length > 1) {
          m.fitBounds(bounds, { padding: 48, maxZoom: 15, duration: 0 });
        }
      });
    })();

    return () => {
      cancelled = true;
      if (map) map.remove();
    };
  }, [markersKey, styleKey]);

  return (
    <div
      ref={containerRef}
      className={className}
      style={{ height: typeof height === "number" ? `${height}px` : height, width: "100%" }}
      aria-label="Interactive map"
      role="application"
    />
  );
}
