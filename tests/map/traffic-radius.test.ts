/** Traffic coverage uses flow tiles for the property radius, not the viewport. */
import { describe, expect, test } from "bun:test";
import {
  FLOW_TILE_ZOOM,
  PROPERTY_TRAFFIC_RADIUS_KM,
  flowTileRefsForRadius,
} from "@/lib/map/tomtom/flow-tiles";
import { clipCoordinatesToRadiusKm } from "@/lib/map/traffic-geometry";

function distanceKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const r = 6371;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLng = ((lng2 - lng1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((lat1 * Math.PI) / 180) * Math.cos((lat2 * Math.PI) / 180) * Math.sin(dLng / 2) ** 2;
  return 2 * r * Math.asin(Math.sqrt(a));
}

describe("property-radius traffic flow tiles", () => {
  test("covers the 5 km box with a bounded tile set", () => {
    expect(PROPERTY_TRAFFIC_RADIUS_KM).toBe(5);
    const refs = flowTileRefsForRadius(3.139, 101.6869, 5);
    expect(refs.length).toBeGreaterThanOrEqual(9);
    expect(refs.length).toBeLessThanOrEqual(49);
    expect(refs.every((ref) => ref.z === FLOW_TILE_ZOOM)).toBe(true);
    expect(refs.some((ref) => ref.x === 12819 && ref.y === 8049)).toBe(true);
  });

  test("clips road geometry to the property radius", () => {
    const centre: [number, number] = [101.6869, 3.139];
    const clipped = clipCoordinatesToRadiusKm(
      [
        [101.5, 3.139],
        [101.87, 3.139],
      ],
      centre,
      5,
    );
    expect(clipped.length).toBeGreaterThanOrEqual(2);
    for (const [lng, lat] of clipped) {
      expect(distanceKm(centre[1], centre[0], lat, lng)).toBeLessThanOrEqual(5.05);
    }
  });

  test("tile coverage stays valid for other Malaysian locations", () => {
    for (const [lat, lng] of [[3.139, 101.6869], [4.9, 114.9], [1.35, 103.82]] as const) {
      const refs = flowTileRefsForRadius(lat, lng, 5);
      expect(refs.length).toBeGreaterThan(0);
      expect(refs.every((ref) => ref.x >= 0 && ref.y >= 0)).toBe(true);
    }
  });
});
