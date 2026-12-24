/**
 * [INPUT]: depends on one local Next server, real Better Auth endpoints and Prisma user/session/account/consent/audit data, and Sentinel plugin configuration
 * [OUTPUT]: verifies email sign-up, credential account and consent creation, duplicate rejection, suspended-session blocking, password sign-in, invalid-password rejection, identify metadata, and server plugin registration
 * [POS]: auth user-flow test for Better Auth email sign-up/sign-in and Infinity Sentinel protection
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { db } from "@/lib/core/db";
import { connectLocalApp, testClientIp, type LocalApp } from "../../support/app-client";

const TEST_EMAIL = "workflow-test@gmail.com";
const REGISTER_PASSWORD = "BetterAuthFlow123!";

let server: LocalApp;
const REGISTER_EMAIL = `register-flow-${Date.now()}@gmail.com`;
const SUSPENDED_EMAIL = `suspended-flow-${Date.now()}@gmail.com`;

async function cleanupUser(email: string): Promise<void> {
  const user = await db.user.findUnique({ where: { email }, select: { id: true } });
  if (!user) return;
  await db.session.deleteMany({ where: { userId: user.id } });
  await db.account.deleteMany({ where: { userId: user.id } });
  await db.aiDataConsent.deleteMany({ where: { userId: user.id } });
  await db.user.delete({ where: { id: user.id } });
}

beforeAll(async () => {
  server = await connectLocalApp();
}, 240_000);

afterAll(async () => {
  await cleanupUser(REGISTER_EMAIL);
  await cleanupUser(SUSPENDED_EMAIL);
  await db.$disconnect();
});

describe("Better Auth with Sentinel", () => {
  test("password sign-in still creates a readable session", async () => {
    const response = await fetch(`${server.origin}/api/auth/get-session`, {
      headers: { Cookie: server.cookie },
    });
    expect(response.status).toBe(200);
    const body = (await response.json()) as { user?: { email?: string } } | null;
    expect(body?.user?.email).toBe(TEST_EMAIL);
  });

  test("wrong password is rejected without taking auth down", async () => {
    const response = await fetch(`${server.origin}/api/auth/sign-in/email`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Origin: server.origin, "X-Forwarded-For": testClientIp() },
      body: JSON.stringify({ email: TEST_EMAIL, password: "definitely-wrong-password" }),
    });
    expect(response.status).toBe(401);
  });

  test("login page exposes the project identify URL for sentinelClient", async () => {
    const response = await fetch(`${server.origin}/login`);
    expect(response.status).toBe(200);
    const html = await response.text();
    expect(html).toContain("better-auth-identify-url");
    expect(html).toContain("kv.better-auth.com/api/v1/projects/");
  });

  test("server registers dash and sentinel plugins", async () => {
    const { betterAuthServer } = await import("@/lib/auth/better");
    const ids = (betterAuthServer.options.plugins ?? []).map((plugin) => plugin.id);
    expect(ids).toContain("dash");
    expect(ids).toContain("sentinel");
  });

  test("email registration creates the Better Auth user, credential account, session and consent rows", async () => {
    const response = await fetch(`${server.origin}/api/auth/sign-up/email`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Origin: server.origin, "X-Forwarded-For": testClientIp() },
      body: JSON.stringify({
        name: "Register Flow",
        email: REGISTER_EMAIL,
        password: REGISTER_PASSWORD,
        phone: "+60 12-345 6789",
        newsletter: true,
      }),
    });
    if (response.status !== 200) throw new Error(`registration failed: ${response.status} ${await response.text()}`);
    const body = (await response.json()) as { user?: { id?: string; email?: string; role?: string; status?: string } };
    expect(body.user?.email).toBe(REGISTER_EMAIL);
    expect(body.user?.role).toBe("USER");
    expect(body.user?.status).toBe("ACTIVE");

    const cookie = (response.headers.getSetCookie?.() ?? []).find((value) => value.startsWith("better-auth.session_token"));
    expect(cookie).toBeTruthy();
    const sessionResponse = await fetch(`${server.origin}/api/auth/get-session`, {
      headers: { Cookie: cookie!.split(";")[0] },
    });
    expect(sessionResponse.status).toBe(200);
    const session = (await sessionResponse.json()) as { user?: { email?: string } } | null;
    expect(session?.user?.email).toBe(REGISTER_EMAIL);

    const user = await db.user.findUnique({
      where: { email: REGISTER_EMAIL },
      select: {
        id: true,
        role: true,
        status: true,
        phone: true,
        newsletter: true,
      },
    });
    expect(user).toMatchObject({ role: "USER", status: "ACTIVE", phone: "+60 12-345 6789", newsletter: true });
    const account = await db.account.findFirst({
      where: { userId: user!.id, providerId: "credential" },
      select: { id: true, accountId: true },
    });
    expect(account).toBeTruthy();
    const consents = await db.aiDataConsent.findMany({ where: { userId: user!.id }, select: { consentType: true, status: true, source: true } });
    expect(consents.length).toBe(8);
    expect(consents.every((row) => row.source === "registration")).toBe(true);
    const byType = Object.fromEntries(consents.map((row) => [row.consentType, row.status]));
    expect(byType).toEqual({
      AI_MEMORY: "WITHDRAWN",
      AI_PRODUCT_ANALYSIS: "WITHDRAWN",
      AI_PROCESSING_INTERNAL: "ACTIVE",
      MODEL_TRAINING: "WITHDRAWN",
      CROSS_BORDER_AI: "ACTIVE",
      WEB_ANALYTICS: "WITHDRAWN",
      SESSION_REPLAY: "WITHDRAWN",
      AI_CONTENT_DIAGNOSTICS: "WITHDRAWN",
    });
  });

  test("duplicate registration is refused by Better Auth", async () => {
    const response = await fetch(`${server.origin}/api/auth/sign-up/email`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Origin: server.origin, "X-Forwarded-For": testClientIp() },
      body: JSON.stringify({ name: "Duplicate User", email: REGISTER_EMAIL, password: REGISTER_PASSWORD }),
    });
    expect(response.status).toBe(422);
  });

  test("a suspended account cannot create a Better Auth session", async () => {
    await cleanupUser(SUSPENDED_EMAIL);
    await fetch(`${server.origin}/api/auth/sign-up/email`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Origin: server.origin, "X-Forwarded-For": testClientIp() },
      body: JSON.stringify({ name: "Suspended User", email: SUSPENDED_EMAIL, password: REGISTER_PASSWORD }),
    });
    await db.user.update({ where: { email: SUSPENDED_EMAIL }, data: { status: "SUSPENDED" } });

    const response = await fetch(`${server.origin}/api/auth/sign-in/email`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Origin: server.origin, "X-Forwarded-For": testClientIp() },
      body: JSON.stringify({ email: SUSPENDED_EMAIL, password: REGISTER_PASSWORD }),
    });
    expect(response.status).toBe(403);
    const body = (await response.json()) as { code?: string; message?: string };
    expect(body.code).toBe("ACCOUNT_SUSPENDED");
    const audit = await db.systemLog.findFirst({
      where: { source: "auth", action: "signin.blocked" },
      orderBy: { createdAt: "desc" },
      select: { message: true },
    });
    expect(audit?.message).toContain(SUSPENDED_EMAIL);
  });
});
