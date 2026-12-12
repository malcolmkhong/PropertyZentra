/**
 * Admin/config/data-path coverage for maps: provider registry, setting
 * validation, admin wiring, cache pruning and Prisma model availability.
 */
import { describe, expect, test } from "bun:test";
import { readFile } from "node:fs/promises";
import { PrismaClient } from "@prisma/client";
import {
  DEFAULT_MAP_PROVIDER,
  MAP_PROVIDERS,
  MAP_SETTING_KEYS,
  resolveMapStyle,
} from "@/lib/map/map-providers";
import { FEATURE_SETTING_KEYS } from "@/lib/settings/default-settings";
import { validateSettingValue } from "@/lib/settings/settings-validation";
import { pruneTomTomCache } from "@/lib/map/tomtom/server";
import { pruneTrafficFeedCache } from "@/lib/map/traffic-feed";

const db = new PrismaClient({
  datasources: { db: { url: process.env.DATABASE_URL ?? "file:A:/rq-chat-test/chat-test.db" } },
});

describe("map admin configuration", () => {
  test("provider selection resolves only configured TomTom styles", () => {
    expect(MAP_SETTING_KEYS).toEqual(["mapProvider", "mapProviderApiKey"]);
    for (const provider of MAP_PROVIDERS) {
      const resolved = resolveMapStyle(provider.id, "server-key");
      expect(resolved.styleId).toBe(provider.styleId);
      expect(resolved.hasApiKey).toBe(true);
      expect(JSON.stringify(resolved)).not.toContain("server-key");
    }
    expect(resolveMapStyle(DEFAULT_MAP_PROVIDER, "").hasApiKey).toBe(false);
  });

  test("default settings module loads and does not override map provider rows", () => {
    expect(Array.isArray(FEATURE_SETTING_KEYS)).toBe(true);
    const featureKeys = FEATURE_SETTING_KEYS as readonly { key: string }[];
    expect(featureKeys.some((setting) => setting.key === "mapProvider")).toBe(false);
    expect(featureKeys.some((setting) => setting.key === "mapProviderApiKey")).toBe(false);
  });

  test("map settings validate provider values and secret length", () => {
    expect(validateSettingValue("mapProvider", DEFAULT_MAP_PROVIDER)).toBeNull();
    expect(validateSettingValue("mapProvider", "not-a-map")).toContain("Invalid mapProvider");
    expect(validateSettingValue("mapProviderApiKey", "short-key")).toBeNull();
    expect(validateSettingValue("mapProviderApiKey", "x".repeat(201))).toContain("200 characters");
  });

  test("admin settings editor mounts the map provider field", async () => {
    const source = await readFile("src/app/(admin)/admin/settings/_components/settings-editor.tsx", "utf8");
    expect(source).toContain('from "./map-provider-field"');
    expect(source).toContain("<MapProviderField");

    const field = await readFile("src/app/(admin)/admin/settings/_components/map-provider-field.tsx", "utf8");
    expect(field).toContain("mapProviderApiKey");
    expect(field).toContain("mapProvider");
  });
});

describe("map cache database integration", () => {
  test("Prisma exposes all map cache/history models", () => {
    expect(typeof db.mapCache.findMany).toBe("function");
    expect(typeof db.trafficFeedCache.findMany).toBe("function");
    expect(typeof db.trafficObservation.findMany).toBe("function");
  });

  test("scheduler prune helpers remove expired cache rows but keep observations", async () => {
    const past = new Date(Date.now() - 60_000);
    const future = new Date(Date.now() + 60_000);
    await db.mapCache.deleteMany({ where: { key: { in: ["map-test-expired", "map-test-live"] } } });
    await db.trafficFeedCache.deleteMany({ where: { key: { in: ["FLOW:map-test-expired", "FLOW:map-test-live"] } } });
    await db.trafficObservation.deleteMany({ where: { scope: "map-test" } });

    await db.mapCache.create({
      data: { kind: "SEARCH", scope: "map-test", key: "map-test-expired", payload: "[]", fetchedAt: past, expiresAt: past },
    });
    await db.mapCache.create({
      data: { kind: "SEARCH", scope: "map-test", key: "map-test-live", payload: "[]", fetchedAt: future, expiresAt: future },
    });
    await db.trafficFeedCache.create({
      data: {
        kind: "FLOW",
        scope: "map-test",
        key: "FLOW:map-test-expired",
        payload: "[]",
        fetchedAt: past,
        expiresAt: past,
        refreshing: false,
      },
    });
    await db.trafficFeedCache.create({
      data: {
        kind: "FLOW",
        scope: "map-test",
        key: "FLOW:map-test-live",
        payload: "[]",
        fetchedAt: future,
        expiresAt: future,
        refreshing: false,
      },
    });
    await db.trafficObservation.create({
      data: { kind: "FLOW", scope: "map-test", bucket: "AFTERNOON", capturedAt: past, payload: "[]" },
    });

    const prunedMap = await pruneTomTomCache();
    const prunedTraffic = await pruneTrafficFeedCache();
    expect(prunedMap).toBeGreaterThanOrEqual(1);
    expect(prunedTraffic).toBeGreaterThanOrEqual(1);
    expect(await db.mapCache.findUnique({ where: { kind_scope_key: { kind: "SEARCH", scope: "map-test", key: "map-test-live" } } })).not.toBeNull();
    expect(await db.trafficFeedCache.findUnique({ where: { key: "FLOW:map-test-live" } })).not.toBeNull();
    expect(await db.trafficObservation.count({ where: { scope: "map-test" } })).toBe(1);

    await db.mapCache.deleteMany({ where: { scope: "map-test" } });
    await db.trafficFeedCache.deleteMany({ where: { scope: "map-test" } });
    await db.trafficObservation.deleteMany({ where: { scope: "map-test" } });
  });
});
