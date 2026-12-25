/**
 * [INPUT]: depends on Prisma TrafficFeedCache/TrafficObservation rows, TomTom flow tiles, traffic geometry and bucket helpers
 * [OUTPUT]: exports getTrafficFeed(), aggregateHistoricalLines() and pruneTrafficFeedCache()
 * [POS]: demand-driven live traffic feed for public maps; one shared cache row per coarse area, in-process singleflight for current demand, immediate stale-row return while refreshing, and bounded 3.2-second wait only for a missing first row
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 *
 * This is the only path that reads live TomTom flow for the map. No scheduler runs here, so an
 * unused map triggers no API calls. Every successful refresh is also stored as a traffic
 * observation for history and dropdown buckets.
 */
import { randomUUID } from "node:crypto";
import { db } from "@/lib/core/db";
import { bucketForDate, trafficBucketLabel, type TrafficBucket } from "./traffic-buckets";
import type { TrafficFeedResponse, TrafficLine } from "./traffic-types";
import { aggregateHistoricalLines } from "./traffic-history";
import { clipCoordinatesToRadiusKm } from "./traffic-geometry";
import { loadTrafficFlowTiles, PROPERTY_TRAFFIC_RADIUS_KM } from "./tomtom/flow-tiles";
import { TRAFFIC_DATA_CAVEAT, type TrafficFlow } from "./tomtom/services";

export { aggregateHistoricalLines } from "./traffic-history";

const FEED_KIND = "FLOW";
const TRAFFIC_TTL_MS = 10 * 60 * 1000;
const ERROR_BACKOFF_MS = 60 * 1000;
const LOCK_TIMEOUT_MS = 45 * 1000;
const WAIT_SLICES = 8;
const WAIT_SLICE_MS = 400;
const HISTORY_LIMIT = 288; // 48 hours of observations at 10-minute intervals.

// In-process singleflight: hundreds of visitors on one server instance share a
// single DB-read/refresh path before any connection pool pressure can build.
const globalTrafficLoads = globalThis as typeof globalThis & { __propertyzentraTrafficLoads?: Map<string, Promise<TrafficFeedResponse>> };
const inflightLoads = globalTrafficLoads.__propertyzentraTrafficLoads ?? new Map<string, Promise<TrafficFeedResponse>>();
globalTrafficLoads.__propertyzentraTrafficLoads = inflightLoads;

type FlowLoader = (lat: number, lng: number) => Promise<TrafficFlow>;

type CacheRow = {
  key: string;
  payload: string;
  fetchedAt: Date;
  expiresAt: Date;
  refreshing: boolean;
  refreshStartedAt: Date | null;
  lastError: string | null;
};

function pointScope(lat: number, lng: number): string {
  return `point:${lat.toFixed(3)},${lng.toFixed(3)}`;
}

function feedKey(scope: string): string {
  return `${FEED_KIND}:${scope}`;
}

function parseLines(payload: string): TrafficLine[] {
  try {
    const value = JSON.parse(payload);
    return Array.isArray(value) ? (value as TrafficLine[]) : [];
  } catch {
    return [];
  }
}

function toLines(flow: TrafficFlow): TrafficLine[] {
  const lines: TrafficLine[] = [];
  for (const segment of flow.segments) {
    const filtered = segment.coordinates.filter(
      (point) => Array.isArray(point) && point.length === 2 && Number.isFinite(point[0]) && Number.isFinite(point[1]),
    );
    const coordinates = clipCoordinatesToRadiusKm(
      filtered,
      [flow.point.lng, flow.point.lat],
      PROPERTY_TRAFFIC_RADIUS_KM,
    );
    if (coordinates.length < 2) continue;
    const mid = coordinates[Math.floor(coordinates.length / 2)];
    lines.push({
      id: `${segment.roadClass ?? "road"}|${mid[1].toFixed(4)}|${mid[0].toFixed(4)}`,
      roadClass: segment.roadClass,
      currentSpeed: segment.currentSpeed,
      freeFlowSpeed: segment.freeFlowSpeed,
      speedRatio: segment.speedRatio,
      roadClosure: segment.roadClosure,
      coordinates,
    });
  }
  return lines;
}

function response(args: {
  bucket: TrafficBucket;
  lines: TrafficLine[];
  fetchedAt: Date | null;
  source: TrafficFeedResponse["source"];
  stale?: boolean;
  refreshing?: boolean;
  note?: string | null;
}): TrafficFeedResponse {
  return {
    bucket: args.bucket,
    fetchedAt: args.fetchedAt?.toISOString() ?? null,
    source: args.source,
    stale: args.stale ?? false,
    refreshing: args.refreshing ?? false,
    hasData: args.lines.length > 0,
    note: args.note ?? null,
    lines: args.lines,
    caveat: TRAFFIC_DATA_CAVEAT,
  };
}

function cachedResponse(row: CacheRow, bucket: TrafficBucket, now: Date): TrafficFeedResponse {
  const lines = parseLines(row.payload);
  const stale = row.expiresAt.getTime() <= now.getTime();
  return response({
    bucket,
    lines,
    fetchedAt: row.fetchedAt,
    source: lines.length > 0 ? "cache" : "empty",
    stale,
    refreshing: row.refreshing,
    note: row.refreshing
      ? "Another visitor is refreshing this area. Showing the last shared result until it finishes."
      : stale
        ? "The shared traffic result is being refreshed. Showing the last available data."
        : null,
  });
}

async function claimRefresh(key: string, now: Date): Promise<boolean> {
  const staleLockBefore = new Date(now.getTime() - LOCK_TIMEOUT_MS);
  // Only a non-refreshing stale row may be claimed. This is the stampede guard:
  // after the first visitor sets `refreshing`, every later visitor waits.
  const claimed = await db.trafficFeedCache.updateMany({
    where: {
      key,
      refreshing: false,
      OR: [{ expiresAt: { lte: now } }, { refreshStartedAt: { lte: staleLockBefore } }],
    },
    data: { refreshing: true, refreshStartedAt: now, lastError: null },
  });
  if (claimed.count > 0) return true;

  // A refresh that crashed lost its owner; reclaim only an expired lock.
  const reclaimed = await db.trafficFeedCache.updateMany({
    where: { key, refreshing: true, refreshStartedAt: { lte: staleLockBefore } },
    data: { refreshStartedAt: now, lastError: null },
  });
  if (reclaimed.count > 0) return true;

  // First row for this area. ON CONFLICT DO NOTHING avoids a caught unique-constraint
  // error (and Prisma's error log) when many visitors arrive at the same time.
  const inserted = await db.$executeRaw`
    INSERT INTO "TrafficFeedCache"
      ("id", "kind", "scope", "key", "payload", "fetchedAt", "expiresAt", "refreshing", "refreshStartedAt", "lastError")
    VALUES
      (${randomUUID()}, ${FEED_KIND}, ${key.slice(FEED_KIND.length + 1)}, ${key}, '[]', ${new Date(0)}, ${new Date(0)}, TRUE, ${now}, ${null})
    ON CONFLICT ("key") DO NOTHING
  `;
  return inserted === 1;
}

async function releaseFailedRefresh(key: string, startedAt: Date): Promise<void> {
  await db.trafficFeedCache.updateMany({
    where: { key, refreshing: true, refreshStartedAt: startedAt },
    data: {
      refreshing: false,
      refreshStartedAt: null,
      lastError: "Live traffic refresh failed",
      // Short backoff prevents a failing API from being hammered on each request.
      expiresAt: new Date(Date.now() + ERROR_BACKOFF_MS),
    },
  });
}

async function refreshFeed(args: {
  key: string;
  scope: string;
  lat: number;
  lng: number;
  bucket: TrafficBucket;
  startedAt: Date;
}, load: FlowLoader = loadTrafficFlowTiles): Promise<TrafficFeedResponse> {
  try {
    const flow = await load(args.lat, args.lng);
    const lines = toLines(flow);
    const fetchedAt = new Date();
    const expiresAt = new Date(fetchedAt.getTime() + TRAFFIC_TTL_MS);
    const payload = JSON.stringify(lines);

    // Cache write and observation write are independent; sequential writes avoid a long
    // batch transaction expiring on a cold database.
    await db.trafficFeedCache.upsert({
      where: { key: args.key },
      create: {
        kind: FEED_KIND,
        scope: args.scope,
        key: args.key,
        payload,
        fetchedAt,
        expiresAt,
        refreshing: false,
        refreshStartedAt: null,
        lastError: null,
      },
      update: {
        payload,
        fetchedAt,
        expiresAt,
        refreshing: false,
        refreshStartedAt: null,
        lastError: null,
      },
    });
    await db.trafficObservation.create({
      data: {
        kind: FEED_KIND,
        scope: args.scope,
        bucket: bucketForDate(fetchedAt),
        capturedAt: fetchedAt,
        payload,
      },
    }).catch(() => {});

    return response({
      bucket: args.bucket,
      lines,
      fetchedAt,
      source: lines.length > 0 ? "live" : "empty",
      note: lines.length > 0 ? null : "TomTom returned no road fragments near this point.",
    });
  } catch {
    await releaseFailedRefresh(args.key, args.startedAt);
    const row = await db.trafficFeedCache.findUnique({ where: { key: args.key } });
    if (row && parseLines(row.payload).length > 0) {
      return response({
        bucket: args.bucket,
        lines: parseLines(row.payload),
        fetchedAt: row.fetchedAt,
        source: "cache",
        stale: true,
        note: "Live refresh failed. Showing the last shared traffic result.",
      });
    }
    return response({
      bucket: args.bucket,
      lines: [],
      fetchedAt: null,
      source: "empty",
      note: "Live traffic is temporarily unavailable. Please try again shortly.",
    });
  }
}

async function waitForRefresh(key: string): Promise<CacheRow | null> {
  for (let i = 0; i < WAIT_SLICES; i += 1) {
    const row = await db.trafficFeedCache.findUnique({ where: { key } });
    if (row && !row.refreshing) return row;
    await new Promise((resolve) => setTimeout(resolve, WAIT_SLICE_MS));
  }
  return db.trafficFeedCache.findUnique({ where: { key } });
}

async function historicalFeed(scope: string, bucket: Exclude<TrafficBucket, "NOW">): Promise<TrafficFeedResponse> {
  const observations = await db.trafficObservation.findMany({
    where: { kind: FEED_KIND, scope, bucket },
    orderBy: { capturedAt: "desc" },
    take: HISTORY_LIMIT,
  });
  const lines = aggregateHistoricalLines(observations);
  const label = trafficBucketLabel(bucket);

  return response({
    bucket,
    lines,
    fetchedAt: observations[0]?.capturedAt ?? null,
    source: lines.length > 0 ? "history" : "empty",
    note: lines.length > 0
      ? `Stored ${label.toLowerCase()} records from this platform, in Malaysia local time.`
      : `No ${label.toLowerCase()} records have been collected for this area yet. Records are saved whenever the live feed refreshes while the map is in use.`,
  });
}

async function getTrafficFeedUnshared(args: {
  lat: number;
  lng: number;
  bucket: TrafficBucket;
}, load: FlowLoader = loadTrafficFlowTiles): Promise<TrafficFeedResponse> {
  const scope = pointScope(args.lat, args.lng);
  if (args.bucket !== "NOW") return historicalFeed(scope, args.bucket);

  const key = feedKey(scope);
  const now = new Date();
  const row = await db.trafficFeedCache.findUnique({ where: { key } });
  if (row && !row.refreshing && row.expiresAt.getTime() > now.getTime()) {
    return cachedResponse(row, args.bucket, now);
  }
  if (row && row.refreshing && parseLines(row.payload).length > 0) {
    return cachedResponse(row, args.bucket, now);
  }

  const claimed = await claimRefresh(key, now);
  if (claimed) {
    return refreshFeed({
      key,
      scope,
      lat: args.lat,
      lng: args.lng,
      bucket: args.bucket,
      startedAt: now,
    }, load);
  }

  // Serve the last shared result immediately if it exists; otherwise wait briefly for the first load.
  if (row && parseLines(row.payload).length > 0) return cachedResponse(row, args.bucket, new Date());
  const waited = await waitForRefresh(key);
  if (waited) return cachedResponse(waited, args.bucket, new Date());

  return response({
    bucket: args.bucket,
    lines: [],
    fetchedAt: null,
    source: "empty",
    note: "Traffic is refreshing. Please try again in a moment.",
  });
}

/** Public entry point used by `/api/map/traffic`. Shares one refresh across a server instance. */
export async function getTrafficFeed(args: {
  lat: number;
  lng: number;
  bucket: TrafficBucket;
}, load: FlowLoader = loadTrafficFlowTiles): Promise<TrafficFeedResponse> {
  if (args.bucket !== "NOW") return getTrafficFeedUnshared(args, load);
  const key = feedKey(pointScope(args.lat, args.lng));
  const existing = inflightLoads.get(key);
  if (existing) return existing;

  const task = getTrafficFeedUnshared(args, load);
  inflightLoads.set(key, task);
  try {
    return await task;
  } finally {
    inflightLoads.delete(key);
  }
}

/** Remove stale shared rows; observations are intentionally kept. */
export async function pruneTrafficFeedCache(): Promise<number> {
  const result = await db.trafficFeedCache.deleteMany({
    where: { expiresAt: { lt: new Date() }, refreshing: false },
  });
  return result.count;
}
