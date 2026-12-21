/**
 * Workflow integration tests for governed dataset snapshots.
 * Real Next.js server, real Better Auth cookies, real Neon database.
 */
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { db } from "@/lib/core/db";
import { anonymousFetch, connectLocalApp, signUpWithPassword, testClientIp, type LocalApp } from "../../support/app-client";

const ADMIN_PASSWORD = "workflow-admin-pass-2026";
const ADMIN_EMAIL = "workflow-admin-datasets@gmail.com";
const DATASET_NAME = `Workflow Dataset ${Date.now()}`;

let server: LocalApp;
let adminCookie = "";
let datasetId = "";

beforeAll(async () => {
  server = await connectLocalApp();
  const existing = await db.user.findUnique({ where: { email: ADMIN_EMAIL }, select: { id: true } });
  if (existing) {
    await db.session.deleteMany({ where: { userId: existing.id } });
    await db.account.deleteMany({ where: { userId: existing.id } });
    await db.aiDataConsent.deleteMany({ where: { userId: existing.id } });
    await db.user.delete({ where: { id: existing.id } });
  }
  await signUpWithPassword({ origin: server.origin, name: "Workflow Admin", email: ADMIN_EMAIL, password: ADMIN_PASSWORD });
  await db.user.update({ where: { email: ADMIN_EMAIL }, data: { role: "ADMIN" } });

  const signIn = await fetch(`${server.origin}/api/auth/sign-in/email`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Origin: process.env.BETTER_AUTH_URL || "http://localhost:3000", "X-Forwarded-For": testClientIp() },
    body: JSON.stringify({ email: ADMIN_EMAIL, password: ADMIN_PASSWORD }),
  });
  if (!signIn.ok) throw new Error(`admin sign-in failed: ${signIn.status} ${await signIn.text()}`);
  const setCookie = signIn.headers.getSetCookie?.() ?? [];
  const session = setCookie.find((cookie) => cookie.startsWith("better-auth.session_token="));
  if (!session) throw new Error("no admin session cookie");
  adminCookie = session.split(";")[0];
}, 240_000);

afterAll(async () => {
  if (datasetId) await db.aiDatasetSnapshot.delete({ where: { id: datasetId } }).catch(() => undefined);
  await db.$disconnect();
});

function adminHeaders(): HeadersInit {
  return { Cookie: adminCookie, "Content-Type": "application/json" };
}

describe("dataset governance", () => {
  test("anonymous and member callers are refused", async () => {
    const anonymous = await anonymousFetch()(`${server.origin}/api/admin/data/datasets`);
    expect(anonymous.status).toBe(401);
    const member = await fetch(`${server.origin}/api/admin/data/datasets`, { headers: { Cookie: server.cookie } });
    expect(member.status).toBe(403);
  });

  test("a draft cannot be exported before approval", async () => {
    const created = await fetch(`${server.origin}/api/admin/data/datasets`, {
      method: "POST",
      headers: adminHeaders(),
      body: JSON.stringify({
        name: DATASET_NAME,
        sourceCriteria: "aggregate user roles and statuses",
        consentBasis: "approved internal evaluation; no training use",
        expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60_000).toISOString(),
      }),
    });
    expect(created.status).toBe(200);
    const body = await created.json() as { dataset?: { id?: string; status?: string } };
    datasetId = body.dataset?.id ?? "";
    expect(datasetId.length).toBeGreaterThan(0);
    expect(body.dataset?.status).toBe("DRAFT");

    const refused = await fetch(`${server.origin}/api/admin/data/datasets`, {
      method: "PATCH",
      headers: adminHeaders(),
      body: JSON.stringify({ id: datasetId, action: "export" }),
    });
    expect(refused.status).toBe(403);
  });

  test("approval allows aggregate-only export with cohort suppression", async () => {
    const approved = await fetch(`${server.origin}/api/admin/data/datasets`, {
      method: "PATCH",
      headers: adminHeaders(),
      body: JSON.stringify({ id: datasetId, action: "approve" }),
    });
    expect(approved.status).toBe(200);

    const exported = await fetch(`${server.origin}/api/admin/data/datasets`, {
      method: "PATCH",
      headers: adminHeaders(),
      body: JSON.stringify({ id: datasetId, action: "export" }),
    });
    expect(exported.status).toBe(200);
    const body = await exported.json() as {
      export?: {
        schema?: string;
        consentGate?: string;
        cohorts?: Array<{ role?: string; status?: string; count?: number }>;
        suppressedCohorts?: number;
      };
    };
    expect(body.export?.schema).toBe("propertyzentra.dataset-export.v1");
    expect(body.export?.consentGate).toBe("MODEL_TRAINING");
    expect(Array.isArray(body.export?.cohorts)).toBe(true);
    expect(typeof body.export?.suppressedCohorts).toBe("number");
    for (const cohort of body.export?.cohorts ?? []) expect(cohort.count ?? 0).toBeGreaterThanOrEqual(20);

    const row = await db.aiDatasetSnapshot.findUnique({ where: { id: datasetId } });
    expect(row?.exportedAt).not.toBeNull();
    expect(row?.approvedBy).not.toBeNull();
  });
});
