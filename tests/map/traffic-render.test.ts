/**
 * Traffic rendering contract. This tests the exact data and layer objects that
 * map-view.tsx hands to MapLibre, without needing a browser or a live map.
 */
import { describe, expect, test } from "bun:test";
import {
  TRAFFIC_GLOW_LAYER_ID,
  TRAFFIC_LINE_LAYER_ID,
  TRAFFIC_SOURCE_ID,
  drawTrafficLines,
  trafficFeatureCollection,
  trafficLevel,
} from "@/components/map/traffic-layer";
import type { TrafficFeedResponse, TrafficLine } from "@/lib/map/traffic-types";

type FakeSource = {
  type: string;
  data: unknown;
  setDataCalls: unknown[];
  setData: (data: unknown) => void;
};

class FakeMap {
  sources = new Map<string, FakeSource>();
  layers = new Map<string, Record<string, unknown>>();
  moved: string[] = [];

  isStyleLoaded() {
    return true;
  }
  getSource(id: string) {
    return this.sources.get(id);
  }
  addSource(id: string, spec: { type: string; data: unknown }) {
    const source: FakeSource = {
      type: spec.type,
      data: spec.data,
      setDataCalls: [],
      setData(data: unknown) {
        this.data = data;
        this.setDataCalls.push(data);
      },
    };
    this.sources.set(id, source);
  }
  removeSource(id: string) {
    this.sources.delete(id);
  }
  getLayer(id: string) {
    return this.layers.get(id);
  }
  addLayer(spec: Record<string, unknown>) {
    this.layers.set(String(spec.id), spec);
  }
  removeLayer(id: string) {
    this.layers.delete(id);
  }
  moveLayer(id: string) {
    this.moved.push(id);
  }
  getStyle() {
    return { sources: Object.fromEntries(this.sources) };
  }
  resetStyle() {
    this.sources.clear();
    this.layers.clear();
    this.moved = [];
  }
}

const line = (overrides: Partial<TrafficLine> = {}): TrafficLine => ({
  id: "road|3.1390|101.6869",
  roadClass: "Motorway",
  currentSpeed: 30,
  freeFlowSpeed: 90,
  speedRatio: 0.33,
  roadClosure: false,
  coordinates: [
    [101.6868, 3.1389],
    [101.687, 3.1391],
  ],
  ...overrides,
});

const feed = (lines: TrafficLine[]): TrafficFeedResponse => ({
  bucket: "NOW",
  fetchedAt: new Date().toISOString(),
  source: "live",
  stale: false,
  refreshing: false,
  hasData: lines.length > 0,
  note: null,
  lines,
  caveat: "test",
});

describe("traffic GeoJSON contract", () => {
  test("maps speed ratios to the expected display levels", () => {
    expect(trafficLevel(line({ speedRatio: 0.2 }))).toBe("heavy");
    expect(trafficLevel(line({ speedRatio: 0.45 }))).toBe("slow");
    expect(trafficLevel(line({ speedRatio: 0.7 }))).toBe("moderate");
    expect(trafficLevel(line({ speedRatio: 0.95 }))).toBe("free");
    expect(trafficLevel(line({ roadClosure: true }))).toBe("closed");
    expect(trafficLevel(line({ speedRatio: null }))).toBe("unknown");
  });

  test("produces a valid FeatureCollection with [lng, lat] coordinates", () => {
    const collection = trafficFeatureCollection([line(), line({ id: "road|3.14|101.69" })]);
    expect(collection.type).toBe("FeatureCollection");
    expect(collection.features.length).toBe(2);
    for (const feature of collection.features) {
      expect(feature.type).toBe("Feature");
      expect(feature.geometry.type).toBe("LineString");
      expect(feature.geometry.coordinates.length).toBeGreaterThanOrEqual(2);
      for (const [lng, lat] of feature.geometry.coordinates) {
        expect(Number.isFinite(lng)).toBe(true);
        expect(Number.isFinite(lat)).toBe(true);
        expect(lng).toBeGreaterThan(100);
        expect(lng).toBeLessThan(102);
        expect(lat).toBeGreaterThan(2);
        expect(lat).toBeLessThan(4);
      }
      expect(typeof feature.properties.id).toBe("string");
      expect(typeof feature.properties.level).toBe("string");
    }
  });

  test("does not emit an empty FeatureCollection as a visible layer", () => {
    const fake = new FakeMap();
    drawTrafficLines(fake as never, feed([]));
    expect(fake.getSource(TRAFFIC_SOURCE_ID)).toBeUndefined();
    expect(fake.getLayer(TRAFFIC_LINE_LAYER_ID)).toBeUndefined();
  });
});

describe("traffic MapLibre layer contract", () => {
  test("registers source, glow layer and line layer once", () => {
    const fake = new FakeMap();
    drawTrafficLines(fake as never, feed([line()]));

    const source = fake.getSource(TRAFFIC_SOURCE_ID);
    expect(source?.type).toBe("geojson");
    expect((source?.data as { features?: unknown[] }).features?.length).toBe(1);
    expect(fake.getLayer(TRAFFIC_GLOW_LAYER_ID)).toBeDefined();
    expect(fake.getLayer(TRAFFIC_LINE_LAYER_ID)).toBeDefined();

    const layer = fake.getLayer(TRAFFIC_LINE_LAYER_ID)!;
    expect(layer.type).toBe("line");
    expect(layer.source).toBe(TRAFFIC_SOURCE_ID);
    const paint = layer.paint as Record<string, unknown>;
    expect(paint["line-opacity"]).toBeGreaterThan(0);
    expect(Array.isArray(paint["line-color"])).toBe(true);
    expect(Array.isArray(paint["line-width"])).toBe(true);
    expect(fake.moved).toEqual([TRAFFIC_GLOW_LAYER_ID, TRAFFIC_LINE_LAYER_ID]);
  });

  test("updates the same source when new feed data arrives", () => {
    const fake = new FakeMap();
    drawTrafficLines(fake as never, feed([line()]));
    drawTrafficLines(fake as never, feed([line({ id: "road|new" })]));

    const source = fake.getSource(TRAFFIC_SOURCE_ID)!;
    expect(source.setDataCalls.length).toBe(1);
    const updated = source.setDataCalls[0] as { features: { properties: { id: string } }[] };
    expect(updated.features[0].properties.id).toBe("road|new");
    expect(fake.layers.size).toBe(2);
  });

  test("removes layers and source when the feed becomes empty", () => {
    const fake = new FakeMap();
    drawTrafficLines(fake as never, feed([line()]));
    drawTrafficLines(fake as never, feed([]));
    expect(fake.sources.size).toBe(0);
    expect(fake.layers.size).toBe(0);
  });

  test("recreates source and layers after a style reset", () => {
    const fake = new FakeMap();
    const data = feed([line()]);
    drawTrafficLines(fake as never, data);
    fake.resetStyle();
    drawTrafficLines(fake as never, data);
    expect(fake.getSource(TRAFFIC_SOURCE_ID)).toBeDefined();
    expect(fake.getLayer(TRAFFIC_GLOW_LAYER_ID)).toBeDefined();
    expect(fake.getLayer(TRAFFIC_LINE_LAYER_ID)).toBeDefined();
  });
});
