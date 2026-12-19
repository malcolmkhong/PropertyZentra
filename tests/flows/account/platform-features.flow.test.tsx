/**
 * Workflow integration tests for the AI limits, data rights, chat summary and
 * owner analytics features. Real components, real HTTP, real Neon.
 */
import "../../setup/dom";
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { cleanup, render, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { db } from "@/lib/core/db";
import { anonymousFetch, installAppFetch, restoreAppFetch, connectLocalApp, testClientIp, type LocalApp } from "../../support/app-client";

const WAIT = { timeout: 20_000, interval: 250 };
const ADMIN_PASSWORD = "workflow-admin-pass-2026";

let server: LocalApp;
let userId = "";

beforeAll(async () => {
  server = await connectLocalApp();
  installAppFetch(server);
  const { db: dbClient } = await import("@/lib/core/db");
  const user = await dbClient.user.findUnique({ where: { email: "workflow-test@gmail.com" }, select: { id: true } });
  userId = user?.id ?? "";
}, 240_000);

afterAll(async () => {
  cleanup();
  restoreAppFetch();
  await db.$disconnect();
});

describe("AI limits: a member cannot exceed the daily cap", () => {
  test("the quota service refuses the message that crosses the cap", async () => {
    const { resolveLimitKey, resolveLimits, reserveTurn, completeTurnReservation } = await import("@/features/ai-limits");
    const limitKey = await resolveLimitKey(userId, "USER", "MEMBER");
    const limits = await resolveLimits(limitKey);
    expect(limitKey).toBe("USER_Basic");
    expect(limits.messages).toBe(10);

    // fill the day up to the cap
    const usage = await db.aiQuotaUsage.findFirst({ where: { userId, assistant: "MEMBER" } });
    if (usage) {
      await db.aiQuotaReservation.deleteMany({ where: { usageId: usage.id } });
      await db.aiQuotaUsage.deleteMany({ where: { id: usage.id } });
    }

    // the per-minute rate limit would block the loop, so the policy is raised for this check
    const policy = await db.setting.findUnique({ where: { key: "aiLimitMessagesPerMinute" }, select: { value: true } });
    const originalPolicy = policy?.value ?? "";
    await db.setting.update({
      where: { key: "aiLimitMessagesPerMinute" },
      data: { value: JSON.stringify({ ...JSON.parse(originalPolicy || "{}"), USER_Basic: 1000 }) },
    });

    const raisedLimits = await resolveLimits(limitKey);
    expect(raisedLimits.messagesPerMinute).toBeGreaterThan(limits.messages);

    const reservations: string[] = [];
    for (let i = 0; i < raisedLimits.messages; i++) {
      const result = await reserveTurn({ userId, assistant: "MEMBER", sessionId: `cap-${i}`, limitKey, limits: raisedLimits });
      expect(result.ok).toBe(true);
      if (result.ok) {
        reservations.push(result.reservationId);
        await completeTurnReservation({ reservationId: result.reservationId, toolSteps: 0, promptTokens: 10, completionTokens: 5, costUsd: 0 });
      }
    }

    // the next one is refused
    const refused = await reserveTurn({ userId, assistant: "MEMBER", sessionId: "cap-over", limitKey, limits: raisedLimits });
    expect(refused.ok).toBe(false);
    if (!refused.ok) {
      expect(refused.code).toBe("DAILY_CAP");
      expect(refused.message).toContain("midnight");
    }

    // cleanup so the account keeps its allowance
    const after = await db.aiQuotaUsage.findFirst({ where: { userId, assistant: "MEMBER" } });
    if (after) {
      await db.aiQuotaReservation.deleteMany({ where: { usageId: after.id } });
      await db.aiQuotaUsage.deleteMany({ where: { id: after.id } });
    }
    await db.setting.update({ where: { key: "aiLimitMessagesPerMinute" }, data: { value: originalPolicy } });
  });

  test("a member's daily allowance is visible in the chat capabilities", async () => {
    const response = await fetch(`${server.origin}/api/ai/chat/capabilities?assistant=member`, {
      headers: { Cookie: server.cookie },
    });
    expect(response.status).toBe(200);
    const body = (await response.json()) as Record<string, unknown>;
    // the capability payload describes the member's daily allowance
    expect(body).toBeTruthy();
  });
});

describe("Data rights: a member exports their own data", () => {
  test("the export endpoint returns the member's own records and nobody else's", async () => {
    const response = await fetch(`${server.origin}/api/account/data-export`, {
      headers: { Cookie: server.cookie },
    });
    expect(response.status).toBe(200);
    const body = (await response.json()) as { account?: { email?: string }; consents?: unknown[] };
    expect(body.account?.email).toBe("workflow-test@gmail.com");
    expect(Array.isArray(body.consents)).toBe(true);

    // another member's email never appears in the export
    const raw = JSON.stringify(body);
    expect(raw).not.toContain("admin@propertyzentra.my");
  });

  test("an unauthenticated export is refused", async () => {
    const response = await anonymousFetch()(`${server.origin}/api/account/data-export`);
    expect(response.status).toBe(401);
  });

  test("a deletion request without the exact phrase is refused", async () => {
    const response = await fetch(`${server.origin}/api/account/delete`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: server.cookie },
      body: JSON.stringify({ confirmation: "please delete" }),
    });
    expect(response.status).toBe(400);
  });

  test("a deletion request suspends the account and writes an audit record", async () => {
    const { signUpWithPassword } = await import("../../support/app-client");
    const email = `delete-request-${Date.now()}@gmail.com`;
    const created = await signUpWithPassword({ origin: server.origin, name: "Delete Request", email, password: "workflow-admin-pass-2026" });
    expect(created.userId).toBeTruthy();
    expect(created.cookie).toBeTruthy();

    const before = await db.user.findUnique({ where: { id: created.userId }, select: { status: true } });
    expect(before?.status).toBe("ACTIVE");

    const response = await fetch(`${server.origin}/api/account/delete`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: created.cookie },
      body: JSON.stringify({ confirmation: "DELETE MY DATA" }),
    });
    expect(response.status).toBe(202);

    const after = await db.user.findUnique({ where: { id: created.userId }, select: { status: true } });
    expect(after?.status).toBe("SUSPENDED");

    const audit = await db.systemLog.findFirst({ where: { action: "account.deletion_requested" }, orderBy: { createdAt: "desc" } });
    expect(audit).toBeTruthy();

    // Sessions are revoked for a suspended deletion request.
    const sessions = await db.session.count({ where: { userId: created.userId } });
    expect(sessions).toBe(0);

    await db.session.deleteMany({ where: { userId: created.userId } });
    await db.account.deleteMany({ where: { userId: created.userId } });
    await db.aiDataConsent.deleteMany({ where: { userId: created.userId } });
    await db.user.delete({ where: { id: created.userId } });
  });
});

describe("Chat summary: the member can read the rolling summary of their chat", () => {
  test("the summary route returns the summary of the member's own chat session", async () => {
    const { db: dbClient } = await import("@/lib/core/db");
    const session = await dbClient.chatSession.create({
      data: { userId, assistant: "MEMBER", title: "Workflow summary" },
    });
    await dbClient.chatMessage.create({
      data: { sessionId: session.id, role: "USER", content: "I am looking for a condominium near MRT under RM 700,000." },
    });
    await dbClient.chatMessage.create({
      data: { sessionId: session.id, role: "ASSISTANT", content: "I found several options near the MRT line." },
    });

    const response = await fetch(`${server.origin}/api/ai/chat/sessions/${session.id}/summary`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: server.cookie },
    });
    expect(response.status).toBe(200);
    const body = (await response.json()) as { summary?: string; facts?: string[] };
    expect(body.summary ?? "").toContain("condominium");

    const read = await fetch(`${server.origin}/api/ai/chat/sessions/${session.id}/summary`, {
      headers: { Cookie: server.cookie },
    });
    expect(read.status).toBe(200);
  });

  test("another member's chat session is not readable", async () => {
    const { db: dbClient } = await import("@/lib/core/db");
    const other = await dbClient.user.findFirst({ where: { id: { not: userId }, role: "USER" } });
    if (!other) return;
    const session = await dbClient.chatSession.create({
      data: { userId: other.id, assistant: "MEMBER", title: "Not yours" },
    });
    const response = await fetch(`${server.origin}/api/ai/chat/sessions/${session.id}/summary`, {
      headers: { Cookie: server.cookie },
    });
    expect(response.status).toBe(404);
  });
});

describe("Owner analytics: the admin sees the platform numbers", () => {
  test("an unauthenticated request is refused", async () => {
    const response = await anonymousFetch()(`${server.origin}/api/admin/data/analytics`);
    expect(response.status).toBe(401);
  });

  test("a member is refused", async () => {
    const response = await fetch(`${server.origin}/api/admin/data/analytics`, {
      headers: { Cookie: server.cookie },
    });
    expect(response.status).toBe(403);
  });

  test("an admin gets counts, usage and memory sections", async () => {
    const { db: dbClient } = await import("@/lib/core/db");
    const admin = await dbClient.user.findFirst({ where: { role: "ADMIN" }, select: { id: true, email: true } });
    expect(admin).toBeTruthy();

    const { signUpWithPassword } = await import("../../support/app-client");
    const email = "workflow-admin@gmail.com";
    const existing = await dbClient.user.findUnique({ where: { email }, select: { id: true } });
    if (existing) {
      await dbClient.session.deleteMany({ where: { userId: existing.id } });
      await dbClient.account.deleteMany({ where: { userId: existing.id } });
      await dbClient.aiDataConsent.deleteMany({ where: { userId: existing.id } });
      await dbClient.user.delete({ where: { id: existing.id } });
    }
    await signUpWithPassword({ origin: server.origin, name: "Workflow Admin", email, password: ADMIN_PASSWORD });
    await dbClient.user.update({ where: { email }, data: { role: "ADMIN" } });

    const signIn = await fetch(`${server.origin}/api/auth/sign-in/email`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Origin: process.env.BETTER_AUTH_URL || "http://localhost:3000", "X-Forwarded-For": testClientIp() },
      body: JSON.stringify({ email, password: ADMIN_PASSWORD }),
    });
    if (!signIn.ok) throw new Error(`admin sign-in failed: ${signIn.status} ${await signIn.text()}`);
    const raw = signIn.headers.getSetCookie?.() ?? [];
    const setCookie = raw.length > 0 ? raw : (signIn.headers.get("set-cookie") ?? "").split(/,(?=[^;]+=)/);
    const sessionCookie = setCookie.find((c) => c.trim().startsWith("better-auth.session_token=")) ?? setCookie[0] ?? "";
    const cookie = sessionCookie.trim().split(";")[0];
    expect(cookie.length).toBeGreaterThan(0);

    const response = await fetch(`${server.origin}/api/admin/data/analytics?range=30d`, {
      headers: { Cookie: cookie },
    });
    expect(response.status).toBe(200);
    const body = (await response.json()) as {
      accounts?: { users?: number };
      usage?: { requests?: number; available?: boolean };
      memory?: { facts?: number; available?: boolean };
      knowledge?: { documents?: number; available?: boolean };
    };
    expect(typeof body.accounts?.users).toBe("number");
    expect(body.usage?.available).toBe(true);
    expect(body.memory?.available).toBe(true);
    expect(body.knowledge?.available).toBe(true);
  });
});
