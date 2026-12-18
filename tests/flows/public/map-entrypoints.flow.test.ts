/**
 * [INPUT]: depends on one local Next server, real Prisma data, real Better Auth admin session, and public map routes
 * [OUTPUT]: verifies public map entrypoints render clean server HTML and map API validation rejects invalid requests
 * [POS]: public user-flow test for map entrypoints; runs through the shared local runner with no skipped cases
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { db } from "@/lib/core/db";
import { anonymousFetch, connectLocalApp, signInWithPassword, signUpWithPassword, testClientIp, type LocalApp } from "../../support/app-client";

const STAMP = Date.now();
const ADMIN_EMAIL = `map-flow-admin-${STAMP}@gmail.com`;
const ADMIN_PASSWORD = "MapFlowTest!2026pass";

let server: LocalApp;
let adminCookie = "";
let adminUserId = "";
let areaCandidates: string[] = [];
let propertyCandidates: string[] = [];
let projectCandidates: string[] = [];

type HttpResult = { status: number; text: string; headers: Headers };

async function request(path: string, options: { headers?: HeadersInit; redirect?: "follow" | "manual" | "error" } = {}): Promise<HttpResult> {
  const response = await anonymousFetch()(new URL(path, `${server.origin}/`), {
    redirect: options.redirect ?? "manual",
    headers: options.headers,
  });
  return { status: response.status, text: await response.text(), headers: response.headers };
}

function normalized(html: string): string {
  return html.replace(/\\"/g, '"').replace(/\\n/g, "\n");
}

function expectCleanPage(result: HttpResult, label: string): string {
  expect(result.status, label).toBeGreaterThanOrEqual(200);
  expect(result.status, label).toBeLessThan(500);
  expect(result.text, label).not.toMatch(/application error|internal server error|unhandled runtime error|__next_error__/i);
  return normalized(result.text);
}

function expectMarkup(html: string, markers: string[], label: string): void {
  for (const marker of markers) {
    expect(html.includes(marker), `${label}: missing expected map markup ${JSON.stringify(marker)}`).toBe(true);
  }
}

function expectJson(result: HttpResult, label: string): { result: HttpResult; body: Record<string, unknown> } {
  expect(result.headers.get("content-type") ?? "", label).toContain("application/json");
  let parsed: unknown;
  try {
    parsed = JSON.parse(result.text);
  } catch {
    throw new Error(`${label}: response was not JSON: ${result.text.slice(0, 200)}`);
  }
  expect(typeof parsed, label).toBe("object");
  return { result, body: (parsed ?? {}) as Record<string, unknown> };
}

function extractSlugs(html: string, routePrefix: string): string[] {
  const pattern = new RegExp(`href="${routePrefix.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}/([^"?#]+)"`, "g");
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

async function firstMatchingPage(
  slugs: string[],
  pathFor: (slug: string) => string,
  validate?: (html: string) => boolean,
): Promise<{ slug: string; result: HttpResult }> {
  for (const slug of slugs) {
    const result = await request(pathFor(slug));
    if (result.status === 200 && (!validate || validate(result.text))) return { slug, result };
  }
  throw new Error(`No matching page found among ${slugs.length} candidate slug(s)`);
}

beforeAll(async () => {
  server = await connectLocalApp();
  const created = await signUpWithPassword({ origin: server.origin, name: "Map Flow Admin", email: ADMIN_EMAIL, password: ADMIN_PASSWORD });
  adminUserId = created.userId;
  await db.user.update({ where: { id: adminUserId }, data: { role: "ADMIN" } });
  adminCookie = await signInWithPassword(ADMIN_EMAIL, ADMIN_PASSWORD);

  const [areasProbe, propertiesProbe, projectsProbe] = await Promise.all([request("/areas"), request("/properties"), request("/projects")]);
  areaCandidates = areasProbe.status === 200 ? extractSlugs(areasProbe.text, "/areas").slice(0, 12) : [];
  propertyCandidates = propertiesProbe.status === 200 ? extractSlugs(propertiesProbe.text, "/property").slice(0, 12) : [];
  projectCandidates = projectsProbe.status === 200 ? extractSlugs(projectsProbe.text, "/projects").slice(0, 12) : [];
}, 240_000);

afterAll(async () => {
  if (adminUserId) {
    await db.session.deleteMany({ where: { userId: adminUserId } }).catch(() => undefined);
    await db.account.deleteMany({ where: { userId: adminUserId } }).catch(() => undefined);
    await db.aiDataConsent.deleteMany({ where: { userId: adminUserId } }).catch(() => undefined);
    await db.user.deleteMany({ where: { id: adminUserId } }).catch(() => undefined);
  }
  await db.$disconnect();
});

describe("public map pages", () => {
  test("GET /areas renders the map entrypoint", async () => {
    const html = expectCleanPage(await request("/areas"), "GET /areas");
    expectMarkup(html, ['aria-label="Map of areas"', "Map view", "Area guides"], "GET /areas");
  });

  test("GET /areas/[slug] renders amenities and price trend", async () => {
    const page = await firstMatchingPage(areaCandidates, (slug) => `/areas/${encodeURIComponent(slug)}`);
    const html = expectCleanPage(page.result, `GET /areas/${page.slug}`);
    expect(html).toMatch(/Location (?:&amp;|&) amenities/);
    expectMarkup(html, ["Amenities nearby", "Price trend"], `GET /areas/${page.slug}`);
  });

  test("GET /projects/[slug] renders facilities, location and listings", async () => {
    const page = await firstMatchingPage(projectCandidates, (slug) => `/projects/${encodeURIComponent(slug)}`);
    const html = expectCleanPage(page.result, `GET /projects/${page.slug}`);
    expectMarkup(html, ["Facilities", "Location", "Listings in this building"], `GET /projects/${page.slug}`);
  });

  test("GET /property/[slug] renders location map with traffic mode", async () => {
    const page = await firstMatchingPage(
      propertyCandidates,
      (slug) => `/property/${encodeURIComponent(slug)}`,
      (html) => normalized(html).includes('"traffic":true') && normalized(html).includes("PropertyMap"),
    );
    const html = expectCleanPage(page.result, `GET /property/${page.slug}`);
    expect(html).toMatch(/Traffic (?:&amp;|&) surroundings/);
    expect(html).toMatch(/Location (?:&amp;|&) neighbourhood/);
    expect(html).toContain("PropertyMap");
    expect(html).toContain('"traffic":true');
  });

  test("GET /contact-us renders", async () => {
    const html = expectCleanPage(await request("/contact-us"), "GET /contact-us");
    expectMarkup(html, ["Contact Us", "Find us"], "GET /contact-us");
  });

  test("GET /admin/settings renders the maps settings section for an admin", async () => {
    expect(adminCookie).toContain("session_token");
    const html = expectCleanPage(await request("/admin/settings", { headers: { Cookie: adminCookie } }), "GET /admin/settings");
    expect(html).toMatch(/Settings/);
    expect(html).toMatch(/Data (?:&amp;|&) maps/);
    expect(html).toContain("settings-data-maps");
  });
});

describe("map API validation", () => {
  test("GET /api/map/traffic rejects non-numeric coordinates", async () => {
    const { result, body } = expectJson(await request("/api/map/traffic?lat=abc&lng=abc"), "non-numeric");
    expect(result.status).toBe(400);
    expect(String(body.error)).toContain("Valid lat and lng");
  });

  test("GET /api/map/traffic rejects missing coordinates", async () => {
    const { result, body } = expectJson(await request("/api/map/traffic"), "missing");
    expect(result.status).toBe(400);
    expect(String(body.error)).toContain("Valid lat and lng");
  });

  test("GET /api/map/traffic rejects out-of-range coordinates", async () => {
    const { result, body } = expectJson(await request("/api/map/traffic?lat=999&lng=101.687"), "out-of-range");
    expect(result.status).toBe(400);
    expect(String(body.error)).toContain("Valid lat and lng");
  });

  test("GET /api/map/traffic rejects unknown bucket", async () => {
    const { result, body } = expectJson(await request("/api/map/traffic?lat=3.139&lng=101.687&bucket=NOT_A_BUCKET"), "bad bucket");
    expect(result.status).toBe(400);
    expect(String(body.error)).toContain("Unknown traffic bucket");
    expect(Array.isArray(body.allowed)).toBe(true);
    expect(body.allowed as string[]).toContain("NOW");
  });

  test("GET /api/map/traffic returns a clean feed or graceful 503", async () => {
    const { result, body } = expectJson(await request("/api/map/traffic?lat=3.139&lng=101.687&bucket=NOW"), "valid feed");
    expect([200, 503]).toContain(result.status);
    if (result.status === 200) {
      expect(body.bucket).toBe("NOW");
      expect(Array.isArray(body.lines)).toBe(true);
      expect(typeof body.hasData).toBe("boolean");
      expect(typeof body.caveat).toBe("string");
    } else {
      expect(String(body.error)).toContain("temporarily unavailable");
    }
  });

  test("GET /api/map/tomtom rejects disallowed proxy paths", async () => {
    const sentinel = "MAP_TEST_CLIENT_KEY_SENTINEL";
    const { result, body } = expectJson(await request(`/api/map/tomtom/not-allowed?key=${sentinel}`), "disallowed proxy");
    expect(result.status).toBe(404);
    expect(String(body.error)).toBe("Not allowed");
    expect(result.text).not.toContain(sentinel);
  });
});
