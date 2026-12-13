import { expect, test, type ConsoleMessage, type Page } from "@playwright/test";

type DebugBridge = {
  getSourceData: () => Promise<unknown | null>;
  getLayerIds: () => string[];
  getSourceIds: () => string[];
  getFeed: () => unknown | null;
  isLoaded: () => boolean;
  getRenderedFeatureCount: () => number;
};

declare global {
  interface Window {
    __propertyzentraMapDebug?: DebugBridge;
  }
}

const trafficFeed = (bucket: string, lat = 3.139, lng = 101.6869) => ({
  bucket,
  fetchedAt: new Date().toISOString(),
  source: bucket === "NOW" ? "live" : "history",
  stale: false,
  refreshing: false,
  hasData: true,
  note: null,
  lines: [
    {
      id: "test|3.1390|101.6869",
      roadClass: "Motorway",
      currentSpeed: 30,
      freeFlowSpeed: 90,
      speedRatio: 0.333,
      roadClosure: false,
      coordinates: [
        [lng - 0.0015, lat - 0.001],
        [lng - 0.0005, lat - 0.0005],
        [lng + 0.0005, lat + 0.0005],
      ],
    },
    {
      id: "test|primary",
      roadClass: "Primary road",
      currentSpeed: 80,
      freeFlowSpeed: 90,
      speedRatio: 0.888,
      roadClosure: false,
      coordinates: [
        [lng + 0.0005, lat + 0.0005],
        [lng + 0.0015, lat + 0.001],
      ],
    },
  ],
  caveat: "deterministic browser test data",
});

function watchErrors(page: Page): { consoleErrors: string[]; pageErrors: string[]; failedRequests: string[] } {
  const consoleErrors: string[] = [];
  const pageErrors: string[] = [];
  const failedRequests: string[] = [];
  page.on("console", (message: ConsoleMessage) => {
    if (message.type() === "error") consoleErrors.push(message.text());
  });
  page.on("pageerror", (error) => pageErrors.push(error.message));
  page.on("requestfailed", (request) => {
    const failure = request.failure()?.errorText ?? "";
    if (request.url().includes("favicon") || failure.includes("ERR_ABORTED")) return;
    failedRequests.push(`${request.url()} ${failure}`);
  });
  return { consoleErrors, pageErrors, failedRequests };
}

async function waitForMap(page: Page) {
  await expect(page.locator('[role="application"][aria-label="Interactive map"]')).toBeVisible();
  await page.waitForFunction(() => Boolean(window.__propertyzentraMapDebug), undefined, { timeout: 60_000 });
}

test("traffic feed reaches MapLibre source and layer and survives interactions", async ({ page }) => {
  const requestedBuckets: string[] = [];
  await page.route("**/api/map/traffic?*", async (route) => {
    const url = new URL(route.request().url());
    const bucket = url.searchParams.get("bucket") ?? "NOW";
    const lat = Number(url.searchParams.get("lat") ?? 3.139);
    const lng = Number(url.searchParams.get("lng") ?? 101.6869);
    requestedBuckets.push(bucket);
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify(trafficFeed(bucket, lat, lng)),
    });
  });

  const errors = watchErrors(page);
  await page.goto(
    "/property/setia-sky-residences-tower-b-high-floor-with-direct-klcc-park-view-1",
  );
  await waitForMap(page);
  await page.getByRole("button", { name: "Show traffic" }).click();

  await page.waitForFunction(
    () => Boolean((window.__propertyzentraMapDebug?.getFeed() as { hasData?: boolean } | undefined)?.hasData),
    undefined,
    { timeout: 60_000 },
  );
  await page.waitForFunction(
    () => {
      const bridge = window.__propertyzentraMapDebug;
      return Boolean(bridge && bridge.getSourceIds().includes("traffic-lines-source") && bridge.getLayerIds().length === 2);
    },
    undefined,
    { timeout: 60_000 },
  );
  await page.waitForFunction(() => Boolean(window.__propertyzentraMapDebug?.isLoaded()), undefined, { timeout: 60_000 });
  await page.waitForFunction(
    () => (window.__propertyzentraMapDebug?.getRenderedFeatureCount() ?? 0) > 0,
    undefined,
    { timeout: 60_000 },
  );

  const state = await page.evaluate(async () => {
    const bridge = window.__propertyzentraMapDebug!;
    const data = (await bridge.getSourceData()) as { features?: unknown[] } | null;
    return {
      layers: bridge.getLayerIds(),
      sources: bridge.getSourceIds(),
      features: data?.features?.length ?? 0,
      rendered: bridge.getRenderedFeatureCount(),
      bucket: (bridge.getFeed() as { bucket?: string } | null)?.bucket,
    };
  });

  expect(state.sources).toContain("traffic-lines-source");
  expect(state.layers).toEqual(["traffic-lines-glow", "traffic-lines-layer"]);
  expect(state.features).toBe(2);
  expect(state.rendered).toBeGreaterThan(0);
  expect(state.bucket).toBe("NOW");

  const select = page.locator("label:has-text('Traffic period') select");
  const options = await select.locator("option").allTextContents();
  expect(options).toEqual([
    "Now — Live traffic conditions. Use the latest API data.",
    "Early Morning — Historical traffic records.",
    "Morning Peak — Historical traffic records during rush hour.",
    "Afternoon — Historical traffic records.",
    "Evening Peak — Historical traffic records during rush hour.",
    "Night — Historical traffic records.",
    "Late Night — Historical traffic records.",
  ]);

  await select.selectOption("EARLY_MORNING");
  await page.waitForFunction(
    () => (window.__propertyzentraMapDebug?.getFeed() as { bucket?: string } | null)?.bucket === "EARLY_MORNING",
    undefined,
    { timeout: 30_000 },
  );
  expect(requestedBuckets).toContain("NOW");
  expect(requestedBuckets).toContain("EARLY_MORNING");

  const zoomIn = page.getByRole("button", { name: "Zoom in" });
  if (await zoomIn.count()) await zoomIn.first().click();
  const afterMove = await page.evaluate(() => window.__propertyzentraMapDebug!.getLayerIds());
  expect(afterMove).toEqual(["traffic-lines-glow", "traffic-lines-layer"]);

  await page.getByRole("button", { name: "Hide traffic" }).click();
  const afterHide = await page.evaluate(() => window.__propertyzentraMapDebug!.getLayerIds());
  expect(afterHide).toEqual([]);

  expect(errors.pageErrors).toEqual([]);
  expect(errors.failedRequests).toEqual([]);
  expect(errors.consoleErrors.filter((message) => /traffic layer update failed/i.test(message))).toEqual([]);
});

test("POI toggle loads nearby places and category filters hide them", async ({ page }) => {
  const errors = watchErrors(page);
  await page.goto("/property/setia-sky-residences-tower-b-high-floor-with-direct-klcc-park-view-1");
  await waitForMap(page);

  await page.getByRole("button", { name: "Show nearby places" }).click();
  await expect(page.getByText("Nearby places", { exact: true })).toBeVisible();
  const rows = page.locator("[data-poi-row]");
  await expect(rows.first()).toBeVisible({ timeout: 60_000 });
  const before = await rows.count();

  await page.getByLabel("Gas Stations").uncheck();
  await page.waitForFunction(
    (expected) => document.querySelectorAll("[data-poi-row]").length < expected,
    before,
    { timeout: 30_000 },
  );

  await rows.first().click();
  await expect(page.locator(".maplibregl-popup-content")).toBeVisible({ timeout: 10_000 });

  expect(errors.pageErrors).toEqual([]);
  expect(errors.failedRequests).toEqual([]);
});

test("all public map pages initialize a map without page errors", async ({ page }) => {
  const errors = watchErrors(page);
  const paths = ["/areas", "/contact-us", "/property/setia-sky-residences-tower-b-high-floor-with-direct-klcc-park-view-1"];

  await page.goto("/areas");
  const areaHref = await page.locator('a[href^="/areas/"]').first().getAttribute("href").catch(() => null);
  if (areaHref) paths.push(areaHref);

  await page.goto("/projects");
  const projectHref = await page.locator('a[href^="/projects/"]').first().getAttribute("href").catch(() => null);
  if (projectHref) paths.push(projectHref);

  for (const path of paths) {
    await page.goto(path);
    await waitForMap(page);
  }

  expect(errors.pageErrors).toEqual([]);
  expect(errors.failedRequests).toEqual([]);
});

test("real traffic API smoke test returns drawable lines", async ({ page }) => {
  const baseURL = process.env.MAP_TEST_BASE_URL ?? "http://127.0.0.1:3001";
  const url = new URL("/api/map/traffic?lat=3.13900&lng=101.68690&bucket=NOW", baseURL);
  const response = await page.request.get(url.toString());
  expect(response.ok()).toBe(true);
  const body = await response.json();
  expect(Array.isArray(body.lines)).toBe(true);
  expect(body.lines.length).toBeGreaterThan(0);
  expect(body.lines[0].coordinates.length).toBeGreaterThanOrEqual(2);
});
