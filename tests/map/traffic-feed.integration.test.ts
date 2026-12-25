/**
 * Traffic feed integration: real Prisma cache/history with deterministic loader.
 * No TomTom network calls are made here; browser/API smoke covers real provider.
 */
import { beforeEach, describe, expect, test } from "bun:test";
import { db } from "@/lib/core/db";
import { getTrafficFeed } from "@/lib/map/traffic-feed";
import type { TrafficBucket } from "@/lib/map/traffic-buckets";
import type { TrafficFlow } from "@/lib/map/tomtom/services";

const LAT = 4.9;
const LNG = 114.9;
const SCOPE = `point:${LAT.toFixed(3)},${LNG.toFixed(3)}`;
const KEY = `FLOW:${SCOPE}`;

function fakeFlow(tag = "v1"): TrafficFlow {
  return {
    point: { lat: LAT, lng: LNG },
    segments: [
      {
        roadClass: "Motorway",
        currentSpeed: 60,
        freeFlowSpeed: 90,
        speedRatio: 60 / 90,
        confidence: 0.9,
        roadClosure: false,
        lat: LAT,
        lng: LNG,
        coordinates: [
          [LNG, LAT],
          [LNG + 0.01, LAT + 0.01],
        ],
      },
    ],
    confidentSegments: 1,
    averageSpeedRatio: 60 / 90,
    fetchedAt: new Date().toISOString(),
    fromCache: false,
    caveat: `test ${tag}`,
  };
}

async function resetScope() {
  await db.trafficFeedCache.deleteMany({ where: { key: KEY } });
  await db.trafficObservation.deleteMany({ where: { scope: SCOPE } });
}

async function forceExpired() {
  await db.trafficFeedCache.updateMany({
    where: { key: KEY },
    data: { expiresAt: new Date(Date.now() - 1000), refreshing: false },
  });
}

beforeEach(async () => {
  await resetScope();
});

describe("traffic feed cache and history", () => {
  test("first visitor fetches fresh data and stores one observation", async () => {
    let calls = 0;
    const result = await getTrafficFeed({ lat: LAT, lng: LNG, bucket: "NOW" }, async () => {
      calls += 1;
      return fakeFlow();
    });
    expect(calls).toBe(1);
    expect(result.source).toBe("live");
    expect(result.lines.length).toBe(1);
    expect(await db.trafficObservation.count({ where: { scope: SCOPE } })).toBe(1);
  });

  test("100 concurrent users share one API call and one timestamp", async () => {
    let calls = 0;
    const loader = async () => {
      calls += 1;
      await Bun.sleep(30);
      return fakeFlow("hundred");
    };
    const results = await Promise.all(
      Array.from({ length: 100 }, () => getTrafficFeed({ lat: LAT, lng: LNG, bucket: "NOW" }, loader)),
    );
    expect(calls).toBe(1);
    expect(new Set(results.map((result) => result.fetchedAt)).size).toBe(1);
    expect(results.every((result) => result.lines.length === 1)).toBe(true);
    expect(await db.trafficObservation.count({ where: { scope: SCOPE } })).toBe(1);
  });

  test("1000 concurrent users share one API call", async () => {
    let calls = 0;
    const loader = async () => {
      calls += 1;
      await Bun.sleep(30);
      return fakeFlow("thousand");
    };
    const results = await Promise.all(
      Array.from({ length: 1000 }, () => getTrafficFeed({ lat: LAT, lng: LNG, bucket: "NOW" }, loader)),
    );
    expect(calls).toBe(1);
    expect(new Set(results.map((result) => result.fetchedAt)).size).toBe(1);
    expect(await db.trafficObservation.count({ where: { scope: SCOPE } })).toBe(1);
  }, 30000);

  test("warm requests make no extra API calls", async () => {
    let calls = 0;
    const loader = async () => {
      calls += 1;
      return fakeFlow();
    };
    await getTrafficFeed({ lat: LAT, lng: LNG, bucket: "NOW" }, loader);
    const warm = await getTrafficFeed({ lat: LAT, lng: LNG, bucket: "NOW" }, loader);
    expect(calls).toBe(1);
    expect(warm.source).toBe("cache");
    expect(warm.stale).toBe(false);
  });

  test("first visitor after idle expiry refreshes immediately", async () => {
    let calls = 0;
    const loader = async () => {
      calls += 1;
      return fakeFlow(`idle-${calls}`);
    };
    await getTrafficFeed({ lat: LAT, lng: LNG, bucket: "NOW" }, loader);
    await forceExpired();
    const afterIdle = await getTrafficFeed({ lat: LAT, lng: LNG, bucket: "NOW" }, loader);
    expect(calls).toBe(2);
    expect(afterIdle.source).toBe("live");
    expect(await db.trafficObservation.count({ where: { scope: SCOPE } })).toBe(2);
  });

  test("failed live refresh returns stale data without leaving a refresh lock", async () => {
    const loader = async () => {
      callsForFailure += 1;
      if (callsForFailure === 1) return fakeFlow("good");
      throw new Error("TomTom down");
    };
    let callsForFailure = 0;
    await getTrafficFeed({ lat: LAT, lng: LNG, bucket: "NOW" }, loader);
    await forceExpired();
    const stale = await getTrafficFeed({ lat: LAT, lng: LNG, bucket: "NOW" }, loader);
    expect(stale.stale).toBe(true);
    expect(stale.lines.length).toBe(1);
    const row = await db.trafficFeedCache.findUnique({ where: { key: KEY } });
    expect(row?.refreshing).toBe(false);
  });

  test("stale row already refreshing returns immediately without waiting or another API call", async () => {
    let calls = 0;
    const loader = async () => {
      calls += 1;
      return fakeFlow("refresh");
    };
    await getTrafficFeed({ lat: LAT, lng: LNG, bucket: "NOW" }, loader);
    await forceExpired();
    await db.trafficFeedCache.update({
      where: { key: KEY },
      data: { refreshing: true, refreshStartedAt: new Date() },
    });
    const started = Date.now();
    const result = await getTrafficFeed({ lat: LAT, lng: LNG, bucket: "NOW" }, loader);
    expect(calls).toBe(1);
    expect(result.stale).toBe(true);
    expect(result.refreshing).toBe(true);
    expect(result.lines.length).toBe(1);
    expect(Date.now() - started).toBeLessThan(1000);
  });

  test("all dropdown periods are accepted and historical reads never call live API", async () => {
    let calls = 0;
    const loader = async () => {
      calls += 1;
      return fakeFlow("history");
    };
    await getTrafficFeed({ lat: LAT, lng: LNG, bucket: "NOW" }, loader);

    const periods: TrafficBucket[] = [
      "NOW",
      "EARLY_MORNING",
      "MORNING_PEAK",
      "AFTERNOON",
      "EVENING_PEAK",
      "NIGHT",
      "LATE_NIGHT",
    ];
    for (const bucket of periods) {
      const result = await getTrafficFeed({ lat: LAT, lng: LNG, bucket }, loader);
      expect(result.bucket).toBe(bucket);
    }
    expect(calls).toBe(1);
  });
});
