/**
 * HTTP smoke/integration tests for every map entrypoint page.
 *
 * Env:
 *   MAP_TEST_BASE_URL  Base URL of a running server (default http://127.0.0.1:3001).
 *
 * Tests skip cleanly when no server answers. No screenshots or browser runtime.
 */
import { describe, expect, test } from "bun:test";

const BASE_URL = (process.env.MAP_TEST_BASE_URL ?? "http://127.0.0.1:3001").replace(/\/+$/, "");
const REQUEST_TIMEOUT_MS = 20_000;
const PROBE_TIMEOUT_MS = 8_000;

type RedirectMode = "follow" | "manual" | "error";
type HttpResult = { status: number; text: string; headers: Headers };
type JsonBody = Record<string, unknown>;

async function request(
  path: string,
  options: { timeoutMs?: number; redirect?: RedirectMode } = {},
): Promise<HttpResult | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), options.timeoutMs ?? REQUEST_TIMEOUT_MS);
  try {
    const response = await fetch(new URL(path, `${BASE_URL}/`), {
      redirect: options.redirect ?? "manual",
      signal: controller.signal,
    });
    return { status: response.status, text: await response.text(), headers: response.headers };
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

function must(result: HttpResult | null, label: string): HttpResult {
  if (!result) throw new Error(`${label}: no HTTP response from ${BASE_URL}`);
  return result;
}

function normalized(html: string): string {
  return html.replace(/\\"/g, '"').replace(/\\n/g, "\n");
}

function expectCleanPage(result: HttpResult | null, label: string): string {
  const response = must(result, label);
  expect(response.status).toBeGreaterThanOrEqual(200);
  expect(response.status).toBeLessThan(500);
  expect(response.text).not.toMatch(/application error|internal server error|unhandled runtime error|__next_error__/i);
  return normalized(response.text);
}

function expectMarkup(html: string, markers: string[], label: string): void {
  for (const marker of markers) {
    if (!html.includes(marker)) {
      throw new Error(`${label}: missing expected map markup ${JSON.stringify(marker)}`);
    }
  }
}

function expectJson(result: HttpResult | null, label: string): { response: HttpResult; body: JsonBody } {
  const response = must(result, label);
  expect(response.headers.get("content-type") ?? "").toContain("application/json");
  let parsed: unknown;
  try {
    parsed = JSON.parse(response.text);
  } catch {
    throw new Error(`${label}: response was not JSON: ${response.text.slice(0, 200)}`);
  }
  expect(typeof parsed).toBe("object");
  return { response, body: (parsed ?? {}) as JsonBody };
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function extractSlugs(html: string, routePrefix: string): string[] {
  const pattern = new RegExp(`href="${escapeRegExp(routePrefix)}/([^"?#]+)"`, "g");
  const slugs = new Set<string>();
  for (const match of html.matchAll(pattern)) {
    const raw = match[1];
    if (!raw || raw === "[slug]") continue;
    try {
      slugs.add(decodeURIComponent(raw));
    } catch {
      slugs.add(raw);
    }
  }
  return [...slugs];
}

type PageCandidate = { slug: string; result: HttpResult };

async function selectPage(
  candidates: string[],
  pathFor: (slug: string) => string,
  validate?: (html: string) => boolean,
): Promise<PageCandidate | null> {
  for (const slug of candidates) {
    const result = await request(pathFor(slug));
    if (result?.status === 200 && (!validate || validate(result.text))) {
      return { slug, result };
    }
  }
  return null;
}

// Known slugs are used first; live listing pages provide fresh fallbacks.
const KNOWN_PROPERTY_SLUGS = [
  "setia-sky-residences-tower-b-high-floor-with-direct-klcc-park-view-1",
  "binjai-8-compact-20",
  "visual-test-property",
];
const KNOWN_AREA_SLUGS = ["mont-kiara", "klcc", "ampang"];
const KNOWN_PROJECT_SLUGS = ["10-mont-kiara", "binjai-8", "casa-tropicana"];

const probe = await request("/areas", { timeoutMs: PROBE_TIMEOUT_MS });
const serverAvailable = probe !== null;
const serverSkipReason = `no response from ${BASE_URL}/areas within ${PROBE_TIMEOUT_MS}ms (set MAP_TEST_BASE_URL to a running server)`;
const serverSkipSuffix = serverAvailable ? "" : ` (skip: ${serverSkipReason})`;
if (!serverAvailable) console.log(`SKIP map entrypoint HTTP tests: ${serverSkipReason}`);

async function discoverCandidates(path: string, prefix: string, known: string[]): Promise<string[]> {
  if (!serverAvailable) return known;
  const result = await request(path);
  const discovered = result?.status === 200 ? extractSlugs(result.text, prefix) : [];
  return [...new Set([...known, ...discovered])].slice(0, 12);
}

const areaCandidates = [
  ...new Set([...KNOWN_AREA_SLUGS, ...(probe?.status === 200 ? extractSlugs(probe.text, "/areas") : [])]),
].slice(0, 12);

const [propertyCandidates, projectCandidates] = await Promise.all([
  discoverCandidates("/properties", "/property", KNOWN_PROPERTY_SLUGS),
  discoverCandidates("/projects", "/projects", KNOWN_PROJECT_SLUGS),
]);

const hasTrafficPayload = (html: string): boolean => {
  const page = normalized(html);
  return (
    page.includes('"traffic":true') &&
    page.includes("PropertyMap") &&
    /Traffic (?:&amp;|&) surroundings/.test(page)
  );
};

const propertyPage = serverAvailable
  ? await selectPage(propertyCandidates, (slug) => `/property/${encodeURIComponent(slug)}`, hasTrafficPayload)
  : null;
const areaPage = serverAvailable
  ? await selectPage(areaCandidates, (slug) => `/areas/${encodeURIComponent(slug)}`)
  : null;
const projectPage = serverAvailable
  ? await selectPage(projectCandidates, (slug) => `/projects/${encodeURIComponent(slug)}`)
  : null;

const adminProbe = serverAvailable ? await request("/admin/settings", { redirect: "manual" }) : null;
const adminReachable = adminProbe?.status === 200;
const adminSkipReason = adminProbe
  ? `admin settings returned ${adminProbe.status}${adminProbe.headers.get("location") ? ` -> ${adminProbe.headers.get("location")}` : ""}`
  : serverSkipReason;
const adminSkipSuffix = adminReachable ? "" : ` (skip: ${adminSkipReason})`;

const propertySkipSuffix = propertyPage
  ? ""
  : ` (skip: no /property slug with serialized traffic payload among ${propertyCandidates.length} candidates)`;
const areaSkipSuffix = areaPage
  ? ""
  : ` (skip: no /areas/[slug] among ${areaCandidates.length} candidates)`;
const projectSkipSuffix = projectPage
  ? ""
  : ` (skip: no /projects/[slug] among ${projectCandidates.length} candidates)`;

describe("map entrypoint pages", () => {
  test.skipIf(!serverAvailable)(`GET /areas${serverSkipSuffix}`, async () => {
    const html = expectCleanPage(probe, "GET /areas");
    expectMarkup(html, ['aria-label="Map of areas"', "Map view", "Area guides"], "GET /areas");
  });

  test.skipIf(!areaPage)(
    `GET /areas/${areaPage?.slug ?? "[slug]"}${serverAvailable ? areaSkipSuffix : serverSkipSuffix}`,
    async () => {
      const html = expectCleanPage(areaPage!.result, "GET /areas/[slug]");
      expect(html).toMatch(/Location (?:&amp;|&) amenities/);
      expectMarkup(html, ["Amenities nearby", "Price trend"], "GET /areas/[slug]");
    },
  );

  test.skipIf(!projectPage)(
    `GET /projects/${projectPage?.slug ?? "[slug]"}${serverAvailable ? projectSkipSuffix : serverSkipSuffix}`,
    async () => {
      const html = expectCleanPage(projectPage!.result, "GET /projects/[slug]");
      expectMarkup(html, ["Facilities", "Location", "Listings in this building"], "GET /projects/[slug]");
    },
  );

  test.skipIf(!propertyPage)(
    `GET /property/${propertyPage?.slug ?? "[slug]"} with traffic dropdown${serverAvailable ? propertySkipSuffix : serverSkipSuffix}`,
    async () => {
      const html = expectCleanPage(propertyPage!.result, "GET /property/[slug]");
      expect(html).toMatch(/Traffic (?:&amp;|&) surroundings/);
      expect(html).toMatch(/Location (?:&amp;|&) neighbourhood/);
      // PropertyMap is the client island that renders the traffic period dropdown when traffic=true.
      expect(html).toContain("PropertyMap");
      expect(html).toContain('"traffic":true');
    },
  );

  test.skipIf(!serverAvailable)(`GET /contact-us${serverSkipSuffix}`, async () => {
    const html = expectCleanPage(await request("/contact-us"), "GET /contact-us");
    expectMarkup(html, ["Contact Us", "Find us"], "GET /contact-us");
  });

  test.skipIf(!adminReachable)(`GET /admin/settings${serverAvailable ? adminSkipSuffix : serverSkipSuffix}`, async () => {
    const html = expectCleanPage(adminProbe, "GET /admin/settings");
    expect(html).toMatch(/Settings/);
    expect(html).toMatch(/Data (?:&amp;|&) maps/);
    expect(html).toContain("settings-maps");
  });
});

describe("map API validation", () => {
  test.skipIf(!serverAvailable)(`GET /api/map/traffic rejects non-numeric coordinates${serverSkipSuffix}`, async () => {
    const { response, body } = expectJson(
      await request("/api/map/traffic?lat=abc&lng=abc"),
      "GET /api/map/traffic non-numeric",
    );
    expect(response.status).toBe(400);
    expect(String(body.error)).toContain("Valid lat and lng");
  });

  test.skipIf(!serverAvailable)(`GET /api/map/traffic rejects missing coordinates${serverSkipSuffix}`, async () => {
    const { response, body } = expectJson(
      await request("/api/map/traffic"),
      "GET /api/map/traffic missing coordinates",
    );
    expect(response.status).toBe(400);
    expect(String(body.error)).toContain("Valid lat and lng");
  });

  test.skipIf(!serverAvailable)(`GET /api/map/traffic rejects out-of-range coordinates${serverSkipSuffix}`, async () => {
    const { response, body } = expectJson(
      await request("/api/map/traffic?lat=999&lng=101.687"),
      "GET /api/map/traffic out-of-range",
    );
    expect(response.status).toBe(400);
    expect(String(body.error)).toContain("Valid lat and lng");
  });

  test.skipIf(!serverAvailable)(`GET /api/map/traffic rejects unknown bucket${serverSkipSuffix}`, async () => {
    const { response, body } = expectJson(
      await request("/api/map/traffic?lat=3.139&lng=101.687&bucket=NOT_A_BUCKET"),
      "GET /api/map/traffic bad bucket",
    );
    expect(response.status).toBe(400);
    expect(String(body.error)).toContain("Unknown traffic bucket");
    expect(Array.isArray(body.allowed)).toBe(true);
    expect(body.allowed as string[]).toContain("NOW");
  });

  test.skipIf(!serverAvailable)(`GET /api/map/traffic returns a clean feed or graceful 503${serverSkipSuffix}`, async () => {
    const { response, body } = expectJson(
      await request("/api/map/traffic?lat=3.139&lng=101.687&bucket=NOW"),
      "GET /api/map/traffic valid",
    );
    expect([200, 503]).toContain(response.status);
    if (response.status === 200) {
      expect(body.bucket).toBe("NOW");
      expect(Array.isArray(body.lines)).toBe(true);
      expect(typeof body.hasData).toBe("boolean");
      expect(typeof body.caveat).toBe("string");
    } else {
      expect(String(body.error)).toContain("temporarily unavailable");
    }
  });

  test.skipIf(!serverAvailable)(`GET /api/map/tomtom rejects disallowed proxy paths${serverSkipSuffix}`, async () => {
    const sentinel = "MAP_TEST_CLIENT_KEY_SENTINEL";
    const { response, body } = expectJson(
      await request(`/api/map/tomtom/not-allowed?key=${sentinel}`),
      "GET /api/map/tomtom disallowed",
    );
    expect(response.status).toBe(404);
    expect(String(body.error)).toBe("Not allowed");
    expect(response.text).not.toContain(sentinel);
  });
});
