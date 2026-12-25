/**
 * [INPUT]: depends on Prisma PoiFeedCache/PoiSnapshot rows and TomTom category search through ./server
 * [OUTPUT]: exports POI_GROUPS, PROPERTY_POI_RADIUS_KM, PoiFeed/PoiItem types and getPropertyPois()
 * [POS]: load-once POI feed for public maps; one row per coarse area, in-process singleflight shares one load, and cross-instance waiters poll at most 8 times over 3.2 seconds before returning empty
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 *
 * Nine practical groups, not the full 610-category catalogue. The same result is also written to
 * PoiSnapshot for future business insight.
 */
import { randomUUID } from "node:crypto";
import { db } from "@/lib/core/db";
import { tomtomFetch } from "./server";

export const PROPERTY_POI_RADIUS_KM = 5;

export const POI_GROUPS = [
  { id: "transit", label: "Transit", query: "station", categorySet: "9942,7380", limit: 12 },
  { id: "groceries", label: "Groceries", query: "supermarket", categorySet: "7332005,9361023,9361009", limit: 12 },
  { id: "shopping", label: "Shopping Mall", query: "mall", categorySet: "7373", limit: 10 },
  { id: "schools", label: "Schools", query: "school", categorySet: "7372", limit: 10 },
  { id: "healthcare", label: "Healthcare", query: "clinic", categorySet: "7321,9373,7326", limit: 12 },
  { id: "parks", label: "Parks", query: "park", categorySet: "9362008,9362011", limit: 10 },
  { id: "fnb", label: "F&B", query: "restaurant", categorySet: "7315,9376006,7315015", limit: 12 },
  { id: "bank", label: "Bank / ATM", query: "bank", categorySet: "7328,7397", limit: 10 },
  { id: "gas", label: "Gas Stations", query: "gas station", categorySet: "7311", limit: 10 },
] as const;

export type PoiGroupId = (typeof POI_GROUPS)[number]["id"];

export type PoiItem = {
  id: string;
  group: PoiGroupId;
  label: string;
  lat: number;
  lng: number;
  distanceKm: number;
};

export type PoiFeed = {
  point: { lat: number; lng: number };
  pois: PoiItem[];
  fetchedAt: string;
  fromCache: boolean;
  source: "snapshot" | "live" | "empty";
};

type RawResult = {
  id?: string;
  dist?: number;
  poi?: { name?: string };
  position?: { lat?: number; lon?: number };
  entryPoints?: { entryPosition?: { lat?: number; lon?: number } }[];
};

const LOCK_TIMEOUT_MS = 45 * 1000;
const WAIT_SLICES = 8;
const WAIT_SLICE_MS = 400;

function scopeFor(near: { lat: number; lng: number }): string {
  return `poi:${near.lat.toFixed(3)},${near.lng.toFixed(3)}`;
}

function parsePois(payload: string): PoiItem[] {
  try {
    const value = JSON.parse(payload);
    return Array.isArray(value) ? (value as PoiItem[]) : [];
  } catch {
    return [];
  }
}

function distanceKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const r = 6371;
  const toRad = (value: number) => (value * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return 2 * r * Math.asin(Math.sqrt(a));
}

async function loadGroup(
  group: (typeof POI_GROUPS)[number],
  near: { lat: number; lng: number },
): Promise<PoiItem[]> {
  const raw = await tomtomFetch<{ results?: RawResult[] }>(
    `/search/2/categorySearch/${encodeURIComponent(group.query)}.json`,
    {
      query: {
        lat: near.lat,
        lon: near.lng,
        radius: PROPERTY_POI_RADIUS_KM * 1000,
        categorySet: group.categorySet,
        limit: group.limit,
        countrySet: "MY",
        language: "en-US",
      },
    },
  );
  return (raw.results ?? []).flatMap((result, index) => {
    const position = result.entryPoints?.[0]?.entryPosition ?? result.position;
    if (typeof position?.lat !== "number" || typeof position.lon !== "number") return [];
    const distance = typeof result.dist === "number" ? result.dist / 1000 : distanceKm(near.lat, near.lng, position.lat, position.lon);
    if (distance > PROPERTY_POI_RADIUS_KM + 0.05) return [];
    return [{
      id: `${group.id}:${result.id ?? `${index}:${position.lat.toFixed(4)},${position.lon.toFixed(4)}`}`,
      group: group.id,
      label: result.poi?.name ?? group.label,
      lat: position.lat,
      lng: position.lon,
      distanceKm: Math.round(distance * 10) / 10,
    }];
  });
}

async function loadAllGroups(near: { lat: number; lng: number }): Promise<PoiItem[]> {
  const groups: PoiItem[][] = [];
  // Sequential calls respect TomTom search rate limits: nine searches once per area, never per visitor.
  for (const group of POI_GROUPS) {
    groups.push(await loadGroup(group, near));
  }
  const seen = new Set<string>();
  return groups.flat().filter((poi) => {
    if (seen.has(poi.id)) return false;
    seen.add(poi.id);
    return true;
  });
}

async function claimLoad(scope: string, now: Date): Promise<boolean> {
  const staleLockBefore = new Date(now.getTime() - LOCK_TIMEOUT_MS);
  const claimed = await db.poiFeedCache.updateMany({
    where: {
      scope,
      payload: "[]",
      refreshing: false,
      OR: [{ refreshStartedAt: null }, { refreshStartedAt: { lte: staleLockBefore } }],
    },
    data: { refreshing: true, refreshStartedAt: now, lastError: null },
  });
  if (claimed.count > 0) return true;

  const reclaimed = await db.poiFeedCache.updateMany({
    where: { scope, refreshing: true, refreshStartedAt: { lte: staleLockBefore } },
    data: { refreshStartedAt: now, lastError: null },
  });
  if (reclaimed.count > 0) return true;

  const inserted = await db.$executeRaw`
    INSERT INTO "PoiFeedCache"
      ("id", "scope", "payload", "fetchedAt", "refreshing", "refreshStartedAt", "lastError")
    VALUES
      (${randomUUID()}, ${scope}, '[]', ${new Date(0)}, TRUE, ${now}, ${null})
    ON CONFLICT ("scope") DO NOTHING
  `;
  return inserted === 1;
}

async function waitForLoad(scope: string) {
  for (let i = 0; i < WAIT_SLICES; i += 1) {
    const row = await db.poiFeedCache.findUnique({ where: { scope } });
    if (row && row.payload !== "[]" && !row.refreshing) return row;
    await new Promise((resolve) => setTimeout(resolve, WAIT_SLICE_MS));
  }
  return db.poiFeedCache.findUnique({ where: { scope } });
}

async function releaseFailedLoad(scope: string, startedAt: Date) {
  await db.poiFeedCache.updateMany({
    where: { scope, refreshing: true, refreshStartedAt: startedAt },
    data: { refreshing: false, refreshStartedAt: null, lastError: "TomTom POI load failed" },
  });
}

// In-process singleflight: concurrent visitors on one server instance share one load and never poll for it.
const globalPoiLoads = globalThis as typeof globalThis & { __propertyzentraPoiLoads?: Map<string, Promise<PoiFeed>> };
const inflightPoiLoads = globalPoiLoads.__propertyzentraPoiLoads ?? new Map<string, Promise<PoiFeed>>();
globalPoiLoads.__propertyzentraPoiLoads = inflightPoiLoads;

/** Cached POIs for the property radius. The first load is the only API load. */
export async function getPropertyPois(near: { lat: number; lng: number }): Promise<PoiFeed> {
  const scope = scopeFor(near);
  const existing = inflightPoiLoads.get(scope);
  if (existing) return existing;
  const task = getPropertyPoisUnshared(near, scope);
  inflightPoiLoads.set(scope, task);
  try {
    return await task;
  } finally {
    inflightPoiLoads.delete(scope);
  }
}

async function getPropertyPoisUnshared(near: { lat: number; lng: number }, scope: string): Promise<PoiFeed> {
  const cached = await db.poiFeedCache.findUnique({ where: { scope } });
  if (cached && cached.payload !== "[]") {
    return {
      point: near,
      pois: parsePois(cached.payload),
      fetchedAt: cached.fetchedAt.toISOString(),
      fromCache: true,
      source: "snapshot",
    };
  }

  const now = new Date();
  if (!(await claimLoad(scope, now))) {
    const waited = await waitForLoad(scope);
    if (waited && waited.payload !== "[]") {
      return {
        point: near,
        pois: parsePois(waited.payload),
        fetchedAt: waited.fetchedAt.toISOString(),
        fromCache: true,
        source: "snapshot",
      };
    }
    return { point: near, pois: [], fetchedAt: now.toISOString(), fromCache: true, source: "empty" };
  }

  try {
    const pois = await loadAllGroups(near);
    const fetchedAt = new Date();
    const payload = JSON.stringify(pois);
    await db.poiFeedCache.upsert({
      where: { scope },
      create: { scope, payload, fetchedAt, refreshing: false, refreshStartedAt: null, lastError: null },
      update: { payload, fetchedAt, refreshing: false, refreshStartedAt: null, lastError: null },
    });
    await db.poiSnapshot.create({ data: { scope, capturedAt: fetchedAt, payload, source: "tomtom" } }).catch(() => {});
    return { point: near, pois, fetchedAt: fetchedAt.toISOString(), fromCache: false, source: pois.length ? "live" : "empty" };
  } catch {
    await releaseFailedLoad(scope, now);
    return { point: near, pois: [], fetchedAt: now.toISOString(), fromCache: true, source: "empty" };
  }
}
