/**
 * Workflow integration tests for admin cost and access-audit endpoints.
 * Real Next.js server, real Better Auth cookies, real Neon database.
 */
import "../setup/dom";
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { db } from "@/lib/core/db";
import { anonymousFetch, installServerFetch, restoreServerFetch, startTestServer, type TestServer } from "./server";

const ADMIN_PASSWORD = "workflow-admin-pass-2026";
const ADMIN_EMAIL = "workflow-admin-governance@propertyzentra.test";

let server: TestServer;
let adminCookie = "";

beforeAll(async () => {
  server = await startTestServer(3213);
  installServerFetch(server);

  const existing = await db.user.findUnique({ where: { email: ADMIN_EMAIL }, select: { id: true } });
  if (existing) {
    await db.session.deleteMany({ where: { userId: existing.id } });
    await db.account.deleteMany({ where: { userId: existing.id } });
    await db.aiDataConsent.deleteMany({ where: { userId: existing.id } });
    await db.user.delete({ where: { id: existing.id } });
  }

  const { createUserAccount } = await import("@/lib/auth/server/user-accounts");
  await createUserAccount({ name: "Workflow Admin", email: ADMIN_EMAIL, password: ADMIN_PASSWORD });
  await db.user.update({ where: { email: ADMIN_EMAIL }, data: { role: "ADMIN" } });

  const signIn = await fetch(`${server.origin}/api/auth/sign-in/email`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Origin: process.env.BETTER_AUTH_URL || "http://localhost:3000" },
    body: JSON.stringify({ email: ADMIN_EMAIL, password: ADMIN_PASSWORD }),
  });
  if (!signIn.ok) throw new Error(`admin sign-in failed: ${signIn.status} ${await signIn.text()}`);
  const setCookie = signIn.headers.getSetCookie?.() ?? [];
  const session = setCookie.find((cookie) => cookie.startsWith("better-auth.session_token="));
  if (!session) throw new Error("no admin session cookie");
  adminCookie = session.split(";")[0];
}, 240_000);

afterAll(async () => {
  restoreServerFetch();
  await server?.stop();
  await db.$disconnect();
});

function adminHeaders(): HeadersInit {
  return { Cookie: adminCookie, "Content-Type": "application/json" };
}

describe("admin cost dashboard API", () => {
  test("anonymous and member callers are refused", async () => {
    const anonymous = await anonymousFetch()(`${server.origin}/api/admin/data/analytics?range=7d`);
    expect(anonymous.status).toBe(401);

    const member = await fetch(`${server.origin}/api/admin/data/analytics?range=7d`, {
      headers: { Cookie: server.cookie },
    });
    expect(member.status).toBe(403);
  });

  test("an admin gets the analytics payload used by the cost page", async () => {
    const response = await fetch(`${server.origin}/api/admin/data/analytics?range=7d`, {
      headers: adminHeaders(),
    });
    expect(response.status).toBe(200);
    const body = await response.json() as {
      usage?: {
        available?: boolean;
        requests?: number | null;
        costUsd?: number | null;
        pricedRequests?: number | null;
        unpricedRequests?: number | null;
        byProvider?: unknown[];
        recent?: unknown[];
      };
    };
    expect(body.usage?.available).toBe(true);
    expect(typeof body.usage?.requests).toBe("number");
    expect(typeof body.usage?.costUsd).toBe("number");
    expect(typeof body.usage?.pricedRequests).toBe("number");
    expect(typeof body.usage?.unpricedRequests).toBe("number");
    expect(Array.isArray(body.usage?.byProvider)).toBe(true);
    expect(Array.isArray(body.usage?.recent)).toBe(true);
  });
});

describe("admin access audit API", () => {
  test("anonymous and member callers are refused", async () => {
    const anonymous = await anonymousFetch()(`${server.origin}/api/admin/data/access-audit`);
    expect(anonymous.status).toBe(401);

    const member = await fetch(`${server.origin}/api/admin/data/access-audit`, {
      headers: { Cookie: server.cookie },
    });
    expect(member.status).toBe(403);
  });

  test("an admin gets merged audit rows and warnings", async () => {
    const admin = await db.user.findUnique({ where: { email: ADMIN_EMAIL }, select: { id: true } });
    expect(admin).toBeTruthy();
    await db.aiMemoryEvent.create({
      data: {
        scopeType: "ADMIN_TEST",
        scopeId: "access-audit-test",
        namespace: "AUDIT_TEST",
        key: "visibility",
        action: "admin_access",
        actorType: "USER",
        actorId: admin?.id ?? null,
        reason: "workflow access audit test",
      },
    });

    const response = await fetch(`${server.origin}/api/admin/data/access-audit?action=admin_access&limit=50`, {
      headers: adminHeaders(),
    });
    expect(response.status).toBe(200);
    const body = await response.json() as { rows?: Array<{ source?: string; action?: string; reason?: string | null }>; warnings?: string[] };
    expect(Array.isArray(body.rows)).toBe(true);
    expect(Array.isArray(body.warnings)).toBe(true);
    expect(body.rows?.some((row) => row.source === "MEMORY" && row.action === "admin_access" && row.reason === "workflow access audit test")).toBe(true);
  });
});
