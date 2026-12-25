/**
 * Workflow integration tests for model dashboard controls.
 * Real Next.js server, real Better Auth cookies, real Neon model catalogue.
 */
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { db } from "@/lib/core/db";
import { anonymousFetch, connectLocalApp, signUpWithPassword, testClientIp, type LocalApp } from "../../support/app-client";

const ADMIN_PASSWORD = "workflow-admin-pass-2026";
const ADMIN_EMAIL = "workflow-admin-models@gmail.com";
const PROVIDER = "workflow-model-test";
const SUFFIX = Date.now();
const MODEL_A = `model-a-${SUFFIX}`;
const MODEL_B = `model-b-${SUFFIX}`;

let server: LocalApp;
let adminCookie = "";
let modelAId = "";
let modelBId = "";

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

  const a = await db.aiModelCatalogue.create({ data: { providerKey: PROVIDER, modelId: MODEL_A, displayName: "Workflow Model A" } });
  const b = await db.aiModelCatalogue.create({ data: { providerKey: PROVIDER, modelId: MODEL_B, displayName: "Workflow Model B" } });
  modelAId = a.id;
  modelBId = b.id;
}, 240_000);

afterAll(async () => {
  if (modelAId) await db.aiModelCatalogue.delete({ where: { id: modelAId } }).catch(() => undefined);
  if (modelBId) await db.aiModelCatalogue.delete({ where: { id: modelBId } }).catch(() => undefined);
  await db.aiUsageLog.deleteMany({ where: { providerId: PROVIDER } }).catch(() => undefined);
  await db.$disconnect();
});

function adminHeaders(): HeadersInit {
  return { Cookie: adminCookie, "Content-Type": "application/json" };
}

type ModelRow = {
  id: string;
  modelId: string;
  isAvailable: boolean;
  isEnabled: boolean;
  isDefaultFast: boolean;
  isDefaultStrong: boolean;
  assignedRoles: string | null;
};

async function getModels(): Promise<ModelRow[]> {
  const response = await fetch(`${server.origin}/api/admin/ai/models`, { headers: adminHeaders() });
  expect(response.status).toBe(200);
  const body = await response.json() as { models: ModelRow[] };
  return body.models;
}

describe("model dashboard controls", () => {
  test("the admin models page renders canonical catalog controls", async () => {
    const response = await fetch(`${server.origin}/admin/ai/models`, { headers: { Cookie: adminCookie } });
    expect(response.status).toBe(200);
    const html = await response.text();
    expect(html).toContain("AI Model Management");
    expect(html).toContain("Available");
    expect(html).toContain("Sync Cloudflare models");
  });

  test("anonymous and member callers cannot update model settings", async () => {
    const anonymous = await anonymousFetch()(`${server.origin}/api/admin/ai/models`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: modelAId, isEnabled: false }),
    });
    expect(anonymous.status).toBe(401);

    const member = await fetch(`${server.origin}/api/admin/ai/models`, {
      method: "PATCH",
      headers: { Cookie: server.cookie, "Content-Type": "application/json" },
      body: JSON.stringify({ id: modelAId, isEnabled: false }),
    });
    expect(member.status).toBe(403);
  });

  test("an admin can save enabled, default and role settings", async () => {
    const response = await fetch(`${server.origin}/api/admin/ai/models`, {
      method: "PATCH",
      headers: adminHeaders(),
      body: JSON.stringify({
        id: modelAId,
        isEnabled: false,
        isAvailable: false,
        isDefaultFast: true,
        assignedRoles: "agent,user",
      }),
    });
    expect(response.status).toBe(200);

    const rows = await getModels();
    const row = rows.find((model) => model.id === modelAId);
    expect(row?.isEnabled).toBe(false);
    expect(row?.isAvailable).toBe(false);
    expect(row?.isDefaultFast).toBe(true);
    expect(row?.assignedRoles).toBe("AGENT,USER");
  });

  test("only one fast default remains active", async () => {
    const response = await fetch(`${server.origin}/api/admin/ai/models`, {
      method: "PATCH",
      headers: adminHeaders(),
      body: JSON.stringify({ id: modelBId, isDefaultFast: true }),
    });
    expect(response.status).toBe(200);

    const rows = await getModels();
    expect(rows.find((model) => model.id === modelAId)?.isDefaultFast).toBe(false);
    expect(rows.find((model) => model.id === modelBId)?.isDefaultFast).toBe(true);
  });

  test("model dashboard shows token usage aggregated by model", async () => {
    await db.aiUsageLog.create({
      data: {
        providerId: PROVIDER,
        providerLabel: "Workflow Models",
        flavor: "openai",
        model: MODEL_A,
        operation: "chat-reply",
        status: "SUCCESS",
        promptTokens: 120,
        completionTokens: 30,
        totalTokens: 150,
        costUsd: 0.02,
        pricingKnown: true,
      },
    });
    try {
      const response = await fetch(`${server.origin}/api/admin/ai/usage`, { headers: adminHeaders() });
      expect(response.status).toBe(200);
      const body = await response.json() as {
        byModel?: Array<{ providerId: string; model: string; requests: number; promptTokens: number; completionTokens: number; totalTokens: number; costUsd: number }>;
      };
      expect(body.byModel?.find((row) => row.providerId === PROVIDER && row.model === MODEL_A)).toMatchObject({
        requests: 1,
        promptTokens: 120,
        completionTokens: 30,
        totalTokens: 150,
        costUsd: 0.02,
      });

      const page = await fetch(`${server.origin}/admin/ai/models`, { headers: { Cookie: adminCookie } });
      expect(page.status).toBe(200);
      expect(await page.text()).toContain("Token usage");
    } finally {
      await db.aiUsageLog.deleteMany({ where: { providerId: PROVIDER } });
    }
  });
});
