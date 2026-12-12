/** MapLibre traffic line source/layer helpers shared by MapView and tests. */
import type { TrafficFeedResponse, TrafficLine } from "@/lib/map/traffic-types";

export const TRAFFIC_SOURCE_ID = "traffic-lines-source";
export const TRAFFIC_GLOW_LAYER_ID = "traffic-lines-glow";
export const TRAFFIC_LINE_LAYER_ID = "traffic-lines-layer";

type LineFeatureCollection = {
  type: "FeatureCollection";
  features: {
    type: "Feature";
    geometry: { type: "LineString"; coordinates: [number, number][] };
    properties: { id: string; level: string; speedRatio: number | null };
  }[];
};

export function trafficLevel(line: TrafficLine): string {
  if (line.roadClosure) return "closed";
  if (line.speedRatio == null) return "unknown";
  if (line.speedRatio < 0.35) return "heavy";
  if (line.speedRatio < 0.6) return "slow";
  if (line.speedRatio < 0.8) return "moderate";
  return "free";
}

export function trafficFeatureCollection(lines: TrafficLine[]): LineFeatureCollection {
  return {
    type: "FeatureCollection",
    features: lines.map((line) => ({
      type: "Feature",
      geometry: { type: "LineString", coordinates: line.coordinates },
      properties: { id: line.id, level: trafficLevel(line), speedRatio: line.speedRatio },
    })),
  };
}

/** Draw backend-cached traffic lines. No TomTom traffic tile module is used. */
export function drawTrafficLines(map: import("maplibre-gl").Map | null, feed: TrafficFeedResponse | null) {
  if (!map) return;
  try {
    const sourceId = TRAFFIC_SOURCE_ID;
    const glowId = TRAFFIC_GLOW_LAYER_ID;
    const lineId = TRAFFIC_LINE_LAYER_ID;

    if (!feed || feed.lines.length === 0) {
      if (map.getLayer(lineId)) map.removeLayer(lineId);
      if (map.getLayer(glowId)) map.removeLayer(glowId);
      if (map.getSource(sourceId)) map.removeSource(sourceId);
      return;
    }

    const data = trafficFeatureCollection(feed.lines);
    if (map.getSource(sourceId)) {
      (map.getSource(sourceId) as import("maplibre-gl").GeoJSONSource).setData(
        data as unknown as Parameters<import("maplibre-gl").GeoJSONSource["setData"]>[0],
      );
    } else {
      map.addSource(sourceId, { type: "geojson", data: data as never });
    }

    const color = [
      "match",
      ["get", "level"],
      "closed", "#b91c1c",
      "heavy", "#ef4444",
      "slow", "#f97316",
      "moderate", "#eab308",
      "free", "#22c55e",
      "#64748b",
    ] as never;

    if (!map.getLayer(glowId)) {
      map.addLayer({
        id: glowId,
        type: "line",
        source: sourceId,
        layout: { "line-cap": "round", "line-join": "round" },
        paint: { "line-color": color, "line-width": 8, "line-opacity": 0.16 },
      });
    }
    if (!map.getLayer(lineId)) {
      map.addLayer({
        id: lineId,
        type: "line",
        source: sourceId,
        layout: { "line-cap": "round", "line-join": "round" },
        paint: {
          "line-color": color,
          "line-width": ["interpolate", ["linear"], ["zoom"], 10, 2.5, 14, 4, 18, 6] as never,
          "line-opacity": 0.92,
        },
      });
    }
    // Keep the feed lines above basemap labels even if the SDK adds layers late.
    if (map.getLayer(glowId)) map.moveLayer(glowId);
    if (map.getLayer(lineId)) map.moveLayer(lineId);
  } catch (error) {
    console.warn("[MapView] traffic layer update failed:", error);
    // A style reload can briefly make the map non-editable; next fetch/style.load/idle redraws.
  }
}
