import type { TrafficBucket } from "./traffic-buckets";

/** One drawable road fragment. Coordinates are GeoJSON order: [lng, lat]. */
export type TrafficLine = {
  id: string;
  roadClass: string | null;
  currentSpeed: number | null;
  freeFlowSpeed: number | null;
  speedRatio: number | null;
  roadClosure: boolean;
  coordinates: [number, number][];
};

/**
 * Server answer consumed by the map overlay. `source` tells the UI whether the
 * lines are a live fetch, the shared 10-minute cache, stored history or empty.
 */
export type TrafficFeedResponse = {
  bucket: TrafficBucket;
  fetchedAt: string | null;
  source: "live" | "cache" | "history" | "empty";
  stale: boolean;
  refreshing: boolean;
  hasData: boolean;
  note: string | null;
  lines: TrafficLine[];
  caveat: string;
};
