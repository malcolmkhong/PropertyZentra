/**
 * [INPUT]: depends on real Next.js server, Better Auth admin session, Prisma rows and admin AI provider APIs
 * [OUTPUT]: verifies custom provider CRUD, credential encryption/masking, settings selection, model refresh failure, test endpoint, key removal and delete
 * [POS]: admin user-flow integration test for the dynamic provider feature
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { db } from "@/lib/core/db";
import { decryptProviderSecret, maskProviderSecret } from "@/lib/ai/providers/secret-box";
import { getSelectedProviderId, setSelectedProviderId } from "@/lib/ai/platform-selection";
import { connectLocalApp, signUpWithPassword, testClientIp, type LocalApp } from "../../support/app-client";

const ADMIN_EMAIL = "workflow-admin-ai-providers@gmail.com";
const ADMIN_PASSWORD = "WorkflowAdmin!2345";
const SUFFIX = Date.now().toString(36);
const PROVIDER_KEY = `flow${SUFFIX}`;
const PROVIDER_ID = `custom_${PROVIDER_KEY}`;
const INITIAL_SECRET = "sk-flow-initial-secret-123456";
const REPLACED_SECRET = "sk-flow-replaced-secret-987654";

let server: LocalApp;
let adminCookie = "";
let adminUserId = "";
let providerRecordId = "";
let originalProviderSelection = "";

beforeAll(async () => {
  server = await connectLocalApp();
  originalProviderSelection = await getSelectedProviderId();

  const existing = await db.user.findUnique({ where: { email: ADMIN_EMAIL }, select: { id: true } });
  if (existing) {
    await db.session.deleteMany({ where: { userId: existing.id } });
    await db.account.deleteMany({ where: { userId: existing.id } });
    await db.aiDataConsent.deleteMany({ where: { userId: existing.id } });
    await db.user.delete({ where: { id: existing.id } });
  }
  await signUpWithPassword({ origin: server.origin, name: "Workflow Admin", email: ADMIN_EMAIL, password: ADMIN_PASSWORD });
  await db.user.update({ where: { email: ADMIN_EMAIL }, data: { role: "ADMIN" } });
  adminUserId = (await db.user.findUniqueOrThrow({ where: { email: ADMIN_EMAIL }, select: { id: true } })).id;

  const signIn = await fetch(`${server.origin}/api/auth/sign-in/email`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Origin: server.origin, "X-Forwarded-For": testClientIp() },
    body: JSON.stringify({ email: ADMIN_EMAIL, password: ADMIN_PASSWORD }),
  });
  if (!signIn.ok) throw new Error(`admin sign-in failed: ${signIn.status}`);
  const session = (signIn.headers.getSetCookie?.() ?? []).find((cookie) => cookie.includes("session_token"));
  if (!session) throw new Error("no admin session cookie");
  adminCookie = session.split(";")[0];
}, 240_000);

afterAll(async () => {
  if (providerRecordId) {
    await db.aiCustomProvider.deleteMany({ where: { id: providerRecordId } }).catch(() => undefined);
  }
  await db.aiProviderConfig.deleteMany({ where: { providerId: PROVIDER_ID } }).catch(() => undefined);
  await db.aiProviderCredential.deleteMany({ where: { providerId: PROVIDER_ID } }).catch(() => undefined);
  await db.aiProviderSelection.deleteMany({ where: { id: "default" } }).catch(() => undefined);
  await setSelectedProviderId(originalProviderSelection).catch(() => undefined);
  await db.systemLog.deleteMany({ where: { message: { contains: "Workflow Custom Provider" } } }).catch(() => undefined);
  if (adminUserId) {
    await db.session.deleteMany({ where: { userId: adminUserId } }).catch(() => undefined);
    await db.account.deleteMany({ where: { userId: adminUserId } }).catch(() => undefined);
    await db.aiDataConsent.deleteMany({ where: { userId: adminUserId } }).catch(() => undefined);
    await db.user.deleteMany({ where: { id: adminUserId } }).catch(() => undefined);
  }
  await db.$disconnect();
});

function adminHeaders(): HeadersInit {
  return { Cookie: adminCookie, "Content-Type": "application/json" };
}

type CustomProviderBody = {
  provider: {
    id: string;
    providerId: string;
    providerKey: string;
    displayName: string;
    apiType: string;
    discoveryEndpoint: string | null;
    isEnabled: boolean;
    hasApiKey: boolean;
    apiKeyMasked: string;
    syncStatus: string;
    lastSyncError: string | null;
    baseUrl: string;
    selectedModel: string;
    modelsCache: { models: { id: string }[] };
    connection: { status: string };
  };
};

describe("custom AI provider admin workflow", () => {
  test("anonymous and member callers cannot manage custom providers", async () => {
    const anonymous = await fetch(`${server.origin}/api/admin/ai/custom-providers`);
    expect(anonymous.status).toBe(401);
    const member = await fetch(`${server.origin}/api/admin/ai/custom-providers`, { headers: { Cookie: server.cookie } });
    expect(member.status).toBe(403);
    const anonymousTest = await fetch(`${server.origin}/api/admin/ai/test`, { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" });
    expect(anonymousTest.status).toBe(401);
  });

  test("the admin AI Providers page renders for an admin", async () => {
    const response = await fetch(`${server.origin}/admin/ai/providers`, { headers: { Cookie: adminCookie } });
    expect(response.status).toBe(200);
    const html = await response.text();
    expect(html).toContain("AI Providers");
    expect(html).toContain("New custom provider");
  });

  test("an admin creates a provider with an encrypted API key and no key in responses", async () => {
    const response = await fetch(`${server.origin}/api/admin/ai/custom-providers`, {
      method: "POST",
      headers: adminHeaders(),
      body: JSON.stringify({
        providerKey: PROVIDER_KEY,
        displayName: "Workflow Custom Provider",
        apiType: "openai_compatible",
        baseUrl: "https://api.flow-test.example/v1",
        discoveryEndpoint: "https://api.flow-test.example/v1/models",
        apiKey: INITIAL_SECRET,
        isEnabled: true,
      }),
    });
    expect(response.status).toBe(200);
    const raw = await response.text();
    expect(raw).not.toContain(INITIAL_SECRET);
    const body = JSON.parse(raw) as CustomProviderBody;
    providerRecordId = body.provider.id;
    expect(body.provider).toMatchObject({
      providerId: PROVIDER_ID,
      providerKey: PROVIDER_KEY,
      displayName: "Workflow Custom Provider",
      apiType: "openai_compatible",
      hasApiKey: true,
      isEnabled: true,
      baseUrl: "https://api.flow-test.example/v1",
    });
    expect(body.provider.apiKeyMasked).toBe(maskProviderSecret(INITIAL_SECRET));
    expect(body.provider).not.toHaveProperty("apiKey");

    const stored = await db.aiCustomProvider.findUniqueOrThrow({ where: { providerKey: PROVIDER_KEY } });
    expect(stored.encryptedApiKey).toBeNull();
    const credential = await db.aiProviderCredential.findUniqueOrThrow({ where: { providerId: PROVIDER_ID } });
    expect(credential.encryptedKey.startsWith("enc:v1:")).toBe(true);
    expect(credential.encryptedKey).not.toContain(INITIAL_SECRET);
    expect(decryptProviderSecret(credential.encryptedKey)).toBe(INITIAL_SECRET);
  });

  test("provider-config exposes the custom provider with masked credentials only", async () => {
    const response = await fetch(`${server.origin}/api/admin/ai/provider-config`, { headers: adminHeaders() });
    expect(response.status).toBe(200);
    const raw = await response.text();
    expect(raw).not.toContain(INITIAL_SECRET);
    const body = JSON.parse(raw) as {
      providers: Record<string, { hasApiKey: boolean; baseUrl: string; apiKeyMasked: string }>;
      customProviders: { providerId: string; providerKey: string }[];
    };
    expect(body.customProviders.some((provider) => provider.providerId === PROVIDER_ID)).toBe(true);
    expect(body.providers[PROVIDER_ID]?.hasApiKey).toBe(true);
    expect(body.providers[PROVIDER_ID]?.baseUrl).toBe("https://api.flow-test.example/v1");
  });

  test("provider-config PUT persists endpoint, model and a newly encrypted key through the custom table", async () => {
    const response = await fetch(`${server.origin}/api/admin/ai/provider-config`, {
      method: "PUT",
      headers: adminHeaders(),
      body: JSON.stringify({
        providerId: PROVIDER_ID,
        patch: {
          baseUrl: "https://api2.flow-test.example/v1",
          selectedModel: "flow-model",
          apiKey: REPLACED_SECRET,
        },
      }),
    });
    expect(response.status).toBe(200);
    const raw = await response.text();
    expect(raw).not.toContain(REPLACED_SECRET);
    const body = JSON.parse(raw) as { ok: boolean; provider: { baseUrl: string; selectedModel: string; hasApiKey: boolean } };
    expect(body.ok).toBe(true);
    expect(body.provider.baseUrl).toBe("https://api2.flow-test.example/v1");
    expect(body.provider.selectedModel).toBe("flow-model");

    const credential = await db.aiProviderCredential.findUniqueOrThrow({ where: { providerId: PROVIDER_ID } });
    expect(decryptProviderSecret(credential.encryptedKey)).toBe(REPLACED_SECRET);
    const configRow = await db.aiProviderConfig.findUniqueOrThrow({ where: { providerId: PROVIDER_ID } });
    expect(configRow.baseUrl).toBe("https://api2.flow-test.example/v1");
    expect(configRow.selectedModel).toBe("flow-model");
  });

  test("custom provider PATCH validates input and updates metadata", async () => {
    const invalid = await fetch(`${server.origin}/api/admin/ai/custom-providers/${providerRecordId}`, {
      method: "PATCH",
      headers: adminHeaders(),
      body: JSON.stringify({ baseUrl: "http://insecure.example/v1" }),
    });
    expect(invalid.status).toBe(400);

    const response = await fetch(`${server.origin}/api/admin/ai/custom-providers/${providerRecordId}`, {
      method: "PATCH",
      headers: adminHeaders(),
      body: JSON.stringify({
        displayName: "Workflow Custom Provider Updated",
        apiType: "anthropic_compatible",
        discoveryEndpoint: "/models",
      }),
    });
    expect(response.status).toBe(200);
    const body = JSON.parse(await response.text()) as CustomProviderBody;
    expect(body.provider).toMatchObject({
      displayName: "Workflow Custom Provider Updated",
      apiType: "anthropic_compatible",
      discoveryEndpoint: "/models",
    });
  });

  test("the custom provider can be selected as the platform provider through settings", async () => {
    const response = await fetch(`${server.origin}/api/admin/settings`, {
      method: "PUT",
      headers: adminHeaders(),
      body: JSON.stringify({ settings: [{ key: "aiProvider", value: PROVIDER_ID }] }),
    });
    expect(response.status).toBe(200);
    const row = await db.aiProviderSelection.findUniqueOrThrow({ where: { id: "default" } });
    expect(row.providerId).toBe(PROVIDER_ID);

    const config = await fetch(`${server.origin}/api/admin/ai/provider-config`, { headers: adminHeaders() });
    const body = JSON.parse(await config.text()) as { global: { aiProvider: string } };
    expect(body.global.aiProvider).toBe(PROVIDER_ID);

    const diagnostics = await fetch(`${server.origin}/api/admin/ai/diagnostics`, { headers: adminHeaders() });
    expect(diagnostics.status).toBe(200);
    const diagnostic = JSON.parse(await diagnostics.text()) as { ok: boolean; providerId: string; issues: unknown[]; system?: { components?: Array<{ id: string; status: string }> } };
    expect(diagnostic.providerId).toBe(PROVIDER_ID);
    expect(diagnostic.ok).toBe(true);
    expect(diagnostic.issues).toEqual([]);
    expect(diagnostic.system?.components?.some((item) => item.id === "ai:provider")).toBe(true);
    expect(diagnostic.system?.components?.some((item) => item.id === "scheduler:worker")).toBe(true);
    expect(diagnostic.system?.components?.some((item) => item.id === "storage:r2")).toBe(true);
  });

  test("model refresh reports connection failure and records sync/connection error", async () => {
    const update = await fetch(`${server.origin}/api/admin/ai/custom-providers/${providerRecordId}`, {
      method: "PATCH",
      headers: adminHeaders(),
      body: JSON.stringify({ baseUrl: "https://flow-refresh.invalid/v1" }),
    });
    expect(update.status).toBe(200);

    const response = await fetch(`${server.origin}/api/admin/ai/models`, {
      method: "POST",
      headers: adminHeaders(),
      body: JSON.stringify({ providerId: PROVIDER_ID }),
    });
    expect(response.status).toBeGreaterThanOrEqual(400);
    const body = JSON.parse(await response.text()) as { error: string; kind?: string };
    expect(body.kind).toBe("network");
    expect(body.error).toContain("could not reach" );

    const record = await db.aiCustomProvider.findUniqueOrThrow({ where: { providerKey: PROVIDER_KEY } });
    expect(record.syncStatus).toBe("error");
    expect(record.lastSyncError).toContain("could not reach");
    const configRow = await db.aiProviderConfig.findUniqueOrThrow({ where: { providerId: PROVIDER_ID } });
    expect(configRow.connectionStatus).toBe("error");
  });

  test("test endpoint reports setup errors without writing an unknown provider entry", async () => {
    const response = await fetch(`${server.origin}/api/admin/ai/test`, {
      method: "POST",
      headers: adminHeaders(),
      body: JSON.stringify({ providerId: "custom_missingprovider" }),
    });
    expect(response.status).toBe(200);
    const body = JSON.parse(await response.text()) as { ok: boolean; error?: string };
    expect(body.ok).toBe(false);
    expect(body.error).toContain("no AI provider");

    const configRow = await db.aiProviderConfig.findUnique({ where: { providerId: "custom_missingprovider" } });
    expect(configRow).toBeNull();
  });

  test("removing the key clears the encrypted credential and deleting removes the provider entry", async () => {
    const removeKey = await fetch(`${server.origin}/api/admin/ai/provider-config/remove-key`, {
      method: "POST",
      headers: adminHeaders(),
      body: JSON.stringify({ providerId: PROVIDER_ID }),
    });
    expect(removeKey.status).toBe(200);
    const removeBody = JSON.parse(await removeKey.text()) as { provider: { hasApiKey: boolean } };
    expect(removeBody.provider.hasApiKey).toBe(false);
    const credential = await db.aiProviderCredential.findUnique({ where: { providerId: PROVIDER_ID } });
    expect(credential).toBeNull();
    const record = await db.aiCustomProvider.findUniqueOrThrow({ where: { providerKey: PROVIDER_KEY } });
    expect(record.encryptedApiKey).toBeNull();

    const deleted = await fetch(`${server.origin}/api/admin/ai/custom-providers/${providerRecordId}`, {
      method: "DELETE",
      headers: adminHeaders(),
    });
    expect(deleted.status).toBe(200);
    providerRecordId = "";
    const gone = await db.aiCustomProvider.findUnique({ where: { providerKey: PROVIDER_KEY } });
    expect(gone).toBeNull();
    expect(await db.aiProviderConfig.findUnique({ where: { providerId: PROVIDER_ID } })).toBeNull();
    expect(await db.aiProviderCredential.findUnique({ where: { providerId: PROVIDER_ID } })).toBeNull();
  });
});


