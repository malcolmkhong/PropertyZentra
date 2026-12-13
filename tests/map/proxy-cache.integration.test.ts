/**
 * Map proxy cache integration: calls the REAL route handler and the REAL
 * settings DB. Only the external TomTom fetch is replaced, so the upstream call
 * count can be measured. No browser, no mocked route logic.
 */
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { NextRequest } from "next/server";
import { db } from "@/lib/core/db";
import { clearProxyCache } from "@/lib/map/tomtom/proxy-cache";

const KEY_SETTING = "mapProviderApiKey";

type RouteModule = typeof import("@/app/api/map/tomtom/[...path]/route");

let route: RouteModule;
const originalFetch = globalThis.fetch;
let upstreamCalls = 0;
let originalKeyValue = "";

const pathParts = ["maps", "orbis", "map-display", "tile", "14", "12824", "8051.pbf"];

function request(ifNoneMatch?: string): NextRequest {
  const headers = new Headers();
  if (ifNoneMatch) headers.set("if-none-match", ifNoneMatch);
  return new NextRequest(`http://localhost/api/map/tomtom/${pathParts.join("/")}?apiVersion=1`, { headers });
}

function context(): { params: Promise<{ path: string[] }> } {
  return { params: Promise.resolve({ path: pathParts }) };
}

async function call(ifNoneMatch?: string) {
  return route.GET(request(ifNoneMatch), context() as never);
}

beforeAll(async () => {
  route = await import("@/app/api/map/tomtom/[...path]/route");
  const setting = await db.setting.findUnique({ where: { key: KEY_SETTING }, select: { value: true } });
  originalKeyValue = setting?.value ?? "";
  await db.setting.upsert({
    where: { key: KEY_SETTING },
    create: { key: KEY_SETTING, value: "workflow-test-key", group: "maps", label: "Map provider API key" },
    update: { value: "workflow-test-key" },
  });
}, 60_000);

afterAll(async () => {
  globalThis.fetch = originalFetch;
  await db.setting.update({ where: { key: KEY_SETTING }, data: { value: originalKeyValue } });
  clearProxyCache();
  await db.$disconnect();
});

describe("TomTom proxy request management", () => {
  test("same tile is fetched from TomTom once; repeat requests are cache hits", async () => {
    clearProxyCache();
    upstreamCalls = 0;
    globalThis.fetch = (async (input: RequestInfo | URL) => {
      upstreamCalls += 1;
      const url = String(typeof input === "string" ? input : input instanceof URL ? input.href : input.url);
      expect(url.startsWith("https://api.tomtom.com/maps/orbis/")).toBe(true);
      return new Response(new Uint8Array([1, 2, 3, 4]), {
        status: 200,
        headers: { "content-type": "application/vnd.mapbox-vector-tile" },
      });
    }) as unknown as typeof fetch;

    const first = await call();
    expect(first.status).toBe(200);
    expect(first.headers.get("x-tomtom-proxy-cache")).toBe("HIT");
    expect(upstreamCalls).toBe(1);

    const second = await call();
    expect(second.status).toBe(200);
    expect(upstreamCalls).toBe(1); // cache prevented the second upstream request
  }, 60_000);

  test("ETag produces a 304 with no upstream call", async () => {
    const first = await call();
    const etag = first.headers.get("etag");
    expect(etag).toBeTruthy();

    const before = upstreamCalls;
    const conditional = await call(etag ?? undefined);
    expect(conditional.status).toBe(304);
    expect(upstreamCalls).toBe(before);
  }, 60_000);

  test("10 simultaneous users requesting one cold tile create one upstream call", async () => {
    clearProxyCache();
    upstreamCalls = 0;
    globalThis.fetch = (async () => {
      upstreamCalls += 1;
      await new Promise((resolve) => setTimeout(resolve, 50));
      return new Response(new Uint8Array([9, 8, 7]), {
        status: 200,
        headers: { "content-type": "application/vnd.mapbox-vector-tile" },
      });
    }) as unknown as typeof fetch;

    const responses = await Promise.all(Array.from({ length: 10 }, () => call()));
    expect(responses.every((response) => response.status === 200)).toBe(true);
    expect(upstreamCalls).toBe(1); // singleflight deduplicated the stampede
  }, 60_000);
});
