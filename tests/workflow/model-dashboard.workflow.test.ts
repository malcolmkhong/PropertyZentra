/**
 * Workflow integration tests for model dashboard controls.
 * Real Next.js server, real Better Auth cookies, real Neon model catalogue.
 */
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { db } from "@/lib/core/db";
import { anonymousFetch, startTestServer, type TestServer } from "./server";

const ADMIN_PASSWORD = "workflow-admin-pass-2026";
const ADMIN_EMAIL = "workflow-admin-models@propertyzentra.test";
const PROVIDER = "workflow-model-test";
const SUFFIX = Date.now();
const MODEL_A = `model-a-${SUFFIX}`;
const MODEL_B = `model-b-${SUFFIX}`;

let server: TestServer;
let adminCookie = "";
let modelAId = "";
let modelBId = "";

beforeAll(async () => {
  server = await startTestServer(3215);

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

  const a = await db.aiModelCatalogue.create({ data: { providerKey: PROVIDER, modelId: MODEL_A, displayName: "Workflow Model A" } });
  const b = await db.aiModelCatalogue.create({ data: { providerKey: PROVIDER, modelId: MODEL_B, displayName: "Workflow Model B" } });
  modelAId = a.id;
  modelBId = b.id;
}, 240_000);

afterAll(async () => {
  if (modelAId) await db.aiModelCatalogue.delete({ where: { id: modelAId } }).catch(() => undefined);
  if (modelBId) await db.aiModelCatalogue.delete({ where: { id: modelBId } }).catch(() => undefined);
  await server?.stop();
  await db.$disconnect();
});

function adminHeaders(): HeadersInit {
  return { Cookie: adminCookie, "Content-Type": "application/json" };
}

type ModelRow = {
  id: string;
  modelId: string;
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
        isDefaultFast: true,
        assignedRoles: "agent,user",
      }),
    });
    expect(response.status).toBe(200);

    const rows = await getModels();
    const row = rows.find((model) => model.id === modelAId);
    expect(row?.isEnabled).toBe(false);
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
});
