/** POI load-once cache and database snapshot behaviour. */
import { describe, expect, test } from "bun:test";
import { PrismaClient } from "@prisma/client";
import { getPropertyPois } from "@/lib/map/tomtom/poi-feed";

const db = new PrismaClient({
  datasources: { db: { url: process.env.DATABASE_URL ?? "file:A:/rq-chat-test/chat-test.db" } },
});
const NEAR = { lat: 5.5, lng: 100.5 };
const SCOPE = "poi:5.500,100.500";

describe("POI database snapshot", () => {
  test("first load saves cache and snapshot, later reads never call TomTom again", async () => {
    await db.poiFeedCache.deleteMany({ where: { scope: SCOPE } });
    await db.poiSnapshot.deleteMany({ where: { scope: SCOPE } });

    const first = await getPropertyPois(NEAR);
    expect(["live", "empty"]).toContain(first.source);

    const cache = await db.poiFeedCache.findUnique({ where: { scope: SCOPE } });
    expect(cache).not.toBeNull();
    expect(cache?.refreshing).toBe(false);

    const snapshots = await db.poiSnapshot.findMany({ where: { scope: SCOPE } });
    expect(snapshots.length).toBe(1);

    const second = await getPropertyPois(NEAR);
    expect(second.source).toBe("snapshot");
    expect(second.fromCache).toBe(true);
    expect(second.fetchedAt).toBe(first.fetchedAt);
    expect(await db.poiSnapshot.count({ where: { scope: SCOPE } })).toBe(1);
  });
});
