/**
 * Full traffic inside a property radius from TomTom Orbis Vector Flow Tiles.
 *
 * Flow Segment Data only returns one nearest road per point. Flow Tiles contain
 * the predefined road shapes for the area, so they are the correct source for
 * "all traffic within 5 km". The map feed clips these lines to the radius and
 * caches one decoded result for all visitors in the 10-minute window.
 */
import { VectorTile } from "@mapbox/vector-tile";
import { PbfReader as Pbf } from "pbf";
import { tomtomFetchBinary } from "./server";
import { TRAFFIC_DATA_CAVEAT, type TrafficFlow, type TrafficFlowSegment } from "./services";

export const FLOW_TILE_ZOOM = 14;
export const PROPERTY_TRAFFIC_RADIUS_KM = 5;
const MAX_LAT = 85;
const EXTENT = 4096;

type TileRef = { x: number; y: number; z: number };

function px(lng: number, z: number): number {
  return ((lng + 180) / 360) * 2 ** z;
}

function py(lat: number, z: number): number {
  const clamped = Math.min(MAX_LAT, Math.max(-MAX_LAT, lat));
  const rad = (clamped * Math.PI) / 180;
  return ((1 - Math.log(Math.tan(rad) + 1 / Math.cos(rad)) / Math.PI) / 2) * 2 ** z;
}

function tileLngLat(ref: TileRef, x: number, y: number): [number, number] {
  const scale = 1 / 2 ** ref.z;
  const worldX = (ref.x + x / EXTENT) * scale;
  const worldY = (ref.y + y / EXTENT) * scale;
  const lng = worldX * 360 - 180;
  const lat = (Math.atan(Math.sinh(Math.PI * (1 - 2 * worldY))) * 180) / Math.PI;
  return [lng, lat];
}

export function flowTileRefsForRadius(lat: number, lng: number, radiusKm: number, z = FLOW_TILE_ZOOM): TileRef[] {
  const north = Math.min(MAX_LAT, lat + radiusKm / 110.574);
  const south = Math.max(-MAX_LAT, lat - radiusKm / 110.574);
  const lngDelta = radiusKm / (111.32 * Math.max(0.01, Math.cos((lat * Math.PI) / 180)));
  const max = 2 ** z - 1;
  const x0 = Math.max(0, Math.min(max, Math.floor(px(lng - lngDelta, z))));
  const x1 = Math.max(0, Math.min(max, Math.floor(px(lng + lngDelta, z))));
  const y0 = Math.max(0, Math.min(max, Math.floor(py(north, z))));
  const y1 = Math.max(0, Math.min(max, Math.floor(py(south, z))));

  const refs: TileRef[] = [];
  for (let x = x0; x <= x1; x += 1) {
    for (let y = y0; y <= y1; y += 1) refs.push({ x, y, z });
  }
  return refs;
}

const ROAD_LABELS: Record<string, string> = {
  motorway: "Motorway",
  trunk: "Trunk road",
  primary: "Primary road",
  secondary: "Secondary road",
  tertiary: "Tertiary road",
  residential: "Residential road",
  service: "Service road",
  other: "Other road",
};

function roadLabel(value: unknown): string | null {
  if (typeof value !== "string" || value.length === 0) return null;
  const [base, suffix] = value.toLowerCase().split("_");
  const label = ROAD_LABELS[base] ?? value;
  return suffix === "link" ? `${label} link` : label;
}

function decodeTile(buffer: ArrayBuffer, ref: TileRef): TrafficFlowSegment[] {
  const tile = new VectorTile(new Pbf(new Uint8Array(buffer)));
  const layer = tile.layers["Traffic flow"];
  if (!layer) return [];

  const segments: TrafficFlowSegment[] = [];
  for (let i = 0; i < layer.length; i += 1) {
    const feature = layer.feature(i);
    if (feature.type !== 2) continue;
    const speedRatio = typeof feature.properties.relative_speed === "number" ? feature.properties.relative_speed : null;
    const roadClass = roadLabel(feature.properties.road_category);
    const roadClosure = feature.properties.road_closure === true || feature.properties.road_closure === 1;

    // MVT features can contain several disjoint LineStrings. Keep each part
    // separate; merging them creates false straight lines across the map.
    for (const line of feature.loadGeometry()) {
      if (line.length < 2) continue;
      const coordinates = line.map((point) => tileLngLat(ref, point.x, point.y));
      const midPoint = line[Math.floor(line.length / 2)];
      const [lng, lat] = tileLngLat(ref, midPoint.x, midPoint.y);
      segments.push({
        roadClass,
        currentSpeed: null,
        freeFlowSpeed: null,
        speedRatio,
        confidence: null,
        roadClosure,
        lat,
        lng,
        coordinates,
      });
    }
  }
  return segments;
}

/** Fetch and decode every flow tile covering the property radius. */
export async function loadTrafficFlowTiles(lat: number, lng: number, radiusKm = 5): Promise<TrafficFlow> {
  const refs = flowTileRefsForRadius(lat, lng, radiusKm);
  const results = await Promise.all(
    refs.map(async (ref) => {
      try {
        const buffer = await tomtomFetchBinary(`/maps/orbis/traffic/tile/flow/${ref.z}/${ref.x}/${ref.y}.pbf`, {
          query: { apiVersion: 1 },
        });
        return decodeTile(buffer, ref);
      } catch {
        return [];
      }
    }),
  );

  const seen = new Set<string>();
  const segments = results.flat().filter((segment) => {
    const key = `${segment.roadClass}|${segment.lat?.toFixed(4)}|${segment.lng?.toFixed(4)}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
  const ratios = segments.map((segment) => segment.speedRatio).filter((ratio): ratio is number => ratio != null);

  return {
    point: { lat, lng },
    segments,
    confidentSegments: segments.length,
    averageSpeedRatio: ratios.length > 0 ? ratios.reduce((sum, ratio) => sum + ratio, 0) / ratios.length : null,
    fetchedAt: new Date().toISOString(),
    fromCache: false,
    caveat: TRAFFIC_DATA_CAVEAT,
  };
}
