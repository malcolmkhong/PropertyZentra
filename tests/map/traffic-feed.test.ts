/**
 * Demand-driven traffic feed helpers: Malaysia time buckets, dropdown labels
 * and historical aggregation. DB/API behaviour is exercised by the live check.
 */
import { describe, expect, test } from "bun:test";
import {
  TRAFFIC_BUCKETS,
  bucketForDate,
  bucketForHour,
  isTrafficBucket,
  trafficBucketLabel,
} from "@/lib/map/traffic-buckets";
import { aggregateHistoricalLines } from "@/lib/map/traffic-history";
import type { TrafficLine } from "@/lib/map/traffic-types";

const line = (overrides: Partial<TrafficLine> = {}): TrafficLine => ({
  id: "road|3.1390|101.6869",
  roadClass: "Primary road",
  currentSpeed: 40,
  freeFlowSpeed: 80,
  speedRatio: 0.5,
  roadClosure: false,
  coordinates: [
    [101.6868, 3.1389],
    [101.6870, 3.1391],
  ],
  ...overrides,
});

describe("traffic buckets", () => {
  test("dropdown offers live Now plus six historical periods", () => {
    expect(TRAFFIC_BUCKETS.map((bucket) => bucket.value)).toEqual([
      "NOW",
      "EARLY_MORNING",
      "MORNING_PEAK",
      "AFTERNOON",
      "EVENING_PEAK",
      "NIGHT",
      "LATE_NIGHT",
    ]);
    expect(TRAFFIC_BUCKETS[0].description).toBe("Live traffic conditions. Use the latest API data.");
    expect(trafficBucketLabel("MORNING_PEAK")).toBe("Morning Peak");
    expect(isTrafficBucket("EVENING_PEAK")).toBe(true);
    expect(isTrafficBucket("BAD")).toBe(false);
  });

  test("hour boundaries cover the whole Malaysian day", () => {
    expect(bucketForHour(4)).toBe("LATE_NIGHT");
    expect(bucketForHour(5)).toBe("EARLY_MORNING");
    expect(bucketForHour(7)).toBe("MORNING_PEAK");
    expect(bucketForHour(10)).toBe("AFTERNOON");
    expect(bucketForHour(17)).toBe("EVENING_PEAK");
    expect(bucketForHour(20)).toBe("NIGHT");
    expect(bucketForHour(23)).toBe("LATE_NIGHT");
  });

  test("date bucket uses Asia/Kuala_Lumpur, not the host clock", () => {
    // 16:00 UTC = midnight in Malaysia.
    expect(bucketForDate(new Date("2026-12-12T16:00:00.000Z"))).toBe("LATE_NIGHT");
  });
});

describe("historical traffic aggregation", () => {
  test("averages repeated observations per road fragment", () => {
    const first = JSON.stringify([line({ currentSpeed: 30, freeFlowSpeed: 80, speedRatio: 0.375 })]);
    const second = JSON.stringify([line({ currentSpeed: 50, freeFlowSpeed: 80, speedRatio: 0.625, roadClosure: true })]);
    const result = aggregateHistoricalLines([
      { capturedAt: new Date("2026-12-12T09:20:00+08:00"), payload: second },
      { capturedAt: new Date("2026-12-12T09:10:00+08:00"), payload: first },
    ]);
    expect(result.length).toBe(1);
    expect(result[0].currentSpeed).toBe(40);
    expect(result[0].freeFlowSpeed).toBe(80);
    expect(result[0].speedRatio).toBeCloseTo(0.5, 5);
    expect(result[0].roadClosure).toBe(true);
    // Newest observation supplies the geometry.
    expect(result[0].coordinates).toEqual(line().coordinates);
  });

  test("ignores malformed saved rows", () => {
    expect(aggregateHistoricalLines([{ capturedAt: new Date(), payload: "{not json" }])).toEqual([]);
  });
});
