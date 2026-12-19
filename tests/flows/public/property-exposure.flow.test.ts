/**
 * [INPUT]: depends on one local Next server, real Prisma properties and public property routes
 * [OUTPUT]: proves unpublished listings never appear in public lists, compare slugs, detail APIs or detail pages, and moderation fields are omitted
 * [POS]: public property visibility flow; covers the public exposure boundary end to end
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { db } from "@/lib/core/db";
import { anonymousFetch, connectLocalApp, type LocalApp } from "../../support/app-client";

let server: LocalApp;
const STAMP = Date.now().toString(36);
const TOKEN = `pzvis${STAMP}`;
const SLUGS = {
  active: `${TOKEN}-active`,
  pending: `${TOKEN}-pending`,
  inactive: `${TOKEN}-inactive`,
};
const createdIds: string[] = [];

async function request(path: string): Promise<{ status: number; text: string }> {
  const response = await anonymousFetch()(new URL(path, `${server.origin}/`), { redirect: "manual" });
  return { status: response.status, text: await response.text() };
}

beforeAll(async () => {
  server = await connectLocalApp();
  for (const [key, status] of [
    ["active", "ACTIVE"],
    ["pending", "PENDING"],
    ["inactive", "INACTIVE"],
  ] as const) {
    const row = await db.property.create({
      data: {
        slug: SLUGS[key],
        title: `${TOKEN} ${key} listing`,
        description: "Visibility flow test listing",
        propertyType: "CONDOMINIUM",
        price: 500000,
        address: `${TOKEN} Test Street`,
        bedrooms: 3,
        bathrooms: 2,
        carParks: 1,
        builtUp: 1000,
        tenure: "FREEHOLD",
        status,
        reviewNote: "internal moderation note",
        source: "ADMIN",
        agentPhone: "0123456789",
        agentEmail: "agent@example.test",
      },
    });
    createdIds.push(row.id);
  }
}, 240_000);

afterAll(async () => {
  if (createdIds.length) await db.property.deleteMany({ where: { id: { in: createdIds } } }).catch(() => undefined);
  await db.$disconnect();
});

describe("public property visibility", () => {
  test("search returns the active listing with public fields only", async () => {
    const result = await request(`/api/properties?q=${TOKEN}`);
    expect(result.status).toBe(200);
    const body = JSON.parse(result.text) as { items?: Array<Record<string, unknown>> };
    const items = body.items ?? [];
    expect(items.map((item) => item.slug)).toEqual([SLUGS.active]);
    const active = items[0] ?? {};
    expect("reviewNote" in active).toBe(false);
    expect("source" in active).toBe(false);
  });

  test("status=PENDING and status=INACTIVE cannot expose unpublished listings", async () => {
    for (const status of ["PENDING", "INACTIVE", "REJECTED"]) {
      const result = await request(`/api/properties?q=${TOKEN}&status=${status}`);
      expect(result.status).toBe(200);
      const body = JSON.parse(result.text) as { items?: Array<{ slug?: string }> };
      const returned = (body.items ?? []).map((item) => item.slug ?? "");
      expect(returned).not.toContain(SLUGS.pending);
      expect(returned).not.toContain(SLUGS.inactive);
    }
  });

  test("compare slugs include only public-status listings", async () => {
    const result = await request(`/api/properties?slugs=${SLUGS.pending},${SLUGS.inactive},${SLUGS.active}`);
    expect(result.status).toBe(200);
    const body = JSON.parse(result.text) as { items?: Array<{ slug?: string }> };
    const returned = (body.items ?? []).map((item) => item.slug ?? "");
    expect(returned).toEqual([SLUGS.active]);
  });

  test("detail API and page refuse unpublished listings and omit moderation fields", async () => {
    const pendingApi = await request(`/api/properties/${SLUGS.pending}`);
    expect(pendingApi.status).toBe(404);
    const pendingPage = await request(`/property/${SLUGS.pending}`);
    // Route params can appear in Next's streamed payload; assert no pending listing content renders.
    expect(pendingPage.text).not.toContain(`${TOKEN} pending listing`);
    expect(pendingPage.text).not.toContain("internal moderation note");
    expect(pendingPage.text).not.toContain("Visibility flow test listing");

    const activeApi = await request(`/api/properties/${SLUGS.active}`);
    expect(activeApi.status).toBe(200);
    const active = JSON.parse(activeApi.text) as Record<string, unknown>;
    expect("reviewNote" in active).toBe(false);
    expect("source" in active).toBe(false);

    const activePage = await request(`/property/${SLUGS.active}`);
    expect(activePage.status).toBe(200);
    expect(activePage.text).not.toContain("internal moderation note");
  });
});
