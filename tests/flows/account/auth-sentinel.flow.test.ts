/**
 * [INPUT]: depends on one local Next server, real Better Auth endpoints and Prisma user/session data, and Sentinel plugin configuration
 * [OUTPUT]: verifies password sign-in and session flow with Sentinel enabled, invalid-password rejection, identify metadata for the browser plugin, and server plugin registration
 * [POS]: auth user-flow test for Better Auth Infinity Sentinel protection
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { db } from "@/lib/core/db";
import { connectLocalApp, type LocalApp } from "../../support/app-client";

const TEST_EMAIL = "workflow-test@propertyzentra.test";

let server: LocalApp;

beforeAll(async () => {
  server = await connectLocalApp();
}, 240_000);

afterAll(async () => {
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
      headers: { "Content-Type": "application/json", Origin: server.origin },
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
});
