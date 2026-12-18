/**
 * Workflow integration tests for admin cost and access-audit endpoints.
 * Real Next.js server, real Better Auth cookies, real Neon database.
 */
import "../../setup/dom";
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { db } from "@/lib/core/db";
import { anonymousFetch, installAppFetch, restoreAppFetch, connectLocalApp, signUpWithPassword, testClientIp, type LocalApp } from "../../support/app-client";

const ADMIN_PASSWORD = "workflow-admin-pass-2026";
const ADMIN_EMAIL = "workflow-admin-governance@gmail.com";

let server: LocalApp;
let adminCookie = "";
let archivedSessionId = "";
let archivedObjectKey = "";
let archivedTenantId = "";
let archivedId = "";

beforeAll(async () => {
  server = await connectLocalApp();
  installAppFetch(server);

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
  restoreAppFetch();
  if (archivedObjectKey) {
    const { deleteR2Object } = await import("@/lib/storage/r2");
    await deleteR2Object(archivedObjectKey).catch(() => undefined);
  }
  if (archivedId) await db.chatArchive.deleteMany({ where: { id: archivedId } }).catch(() => undefined);
  if (archivedSessionId) {
    await db.chatMessage.deleteMany({ where: { sessionId: archivedSessionId } }).catch(() => undefined);
    await db.chatSession.deleteMany({ where: { id: archivedSessionId } }).catch(() => undefined);
  }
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

describe("admin chat archive API", () => {
  test("anonymous and member callers are refused", async () => {
    const anonymous = await anonymousFetch()(`${server.origin}/api/admin/data/archive`);
    expect(anonymous.status).toBe(401);

    const member = await fetch(`${server.origin}/api/admin/data/archive`, {
      headers: { Cookie: server.cookie },
    });
    expect(member.status).toBe(403);
  });

  test("an admin opens the chat archives page", async () => {
    const page = await fetch(`${server.origin}/admin/data/archive`, {
      headers: { Cookie: adminCookie },
    });
    expect(page.status).toBe(200);
    expect(await page.text()).toContain("Chat Archives");
  });

  test("an admin lists archives, restores with checksum verification, and the restore is audited", async () => {
    const admin = await db.user.findUnique({ where: { email: ADMIN_EMAIL }, select: { id: true } });
    expect(admin).toBeTruthy();
    archivedTenantId = admin?.id ?? "";
    archivedSessionId = `archive-admin-flow-${Date.now()}`;
    await db.chatSession.create({
      data: {
        id: archivedSessionId,
        userId: archivedTenantId,
        assistant: "AGENT",
        title: "Admin archive workflow test",
        messages: { create: [{ role: "USER", content: "Archive this admin workflow message." }] },
      },
    });
    const { archiveChatSession } = await import("@/features/archive");
    const archived = await archiveChatSession({ sessionId: archivedSessionId, tenantId: archivedTenantId, role: "AGENT" });
    archivedId = archived.archiveId;
    archivedObjectKey = archived.objectKey;

    const list = await fetch(`${server.origin}/api/admin/data/archive`, { headers: adminHeaders() });
    expect(list.status).toBe(200);
    const listed = await list.json() as { archives?: Array<{ id: string; sessionId: string; checksum: string }> };
    expect(listed.archives?.some((row) => row.id === archivedId && row.sessionId === archivedSessionId)).toBe(true);

    const restore = await fetch(`${server.origin}/api/admin/data/archive`, {
      method: "POST",
      headers: adminHeaders(),
      body: JSON.stringify({ archiveId: archivedId }),
    });
    expect(restore.status).toBe(200);
    const body = await restore.json() as { ok?: boolean; archive?: { schema?: string; sessionId?: string; messages?: unknown[] } };
    expect(body.ok).toBe(true);
    expect(body.archive?.schema).toBe("propertyzentra.chat-archive.v1");
    expect(body.archive?.sessionId).toBe(archivedSessionId);
    expect(JSON.stringify(body.archive)).toContain("Archive this admin workflow message.");

    const audit = await db.systemLog.findFirst({
      where: { source: "admin", action: "chat_archive_restore", message: { contains: archivedId } },
      select: { id: true, meta: true },
    });
    expect(audit).toBeTruthy();
  });
});
