/**
 * [INPUT]: depends on real Prisma DB, custom provider service, provider config store and runtime completion with mocked transport fetch
 * [OUTPUT]: verifies custom provider execution in direct and Gateway modes for OpenAI and Anthropic protocols, including encryption at rest
 * [POS]: integration test for provider/gateway/runtime wiring; no external provider network call is made
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */
import { afterAll, afterEach, beforeAll, describe, expect, test } from "bun:test";
import { db } from "@/lib/core/db";
import { createCustomProvider, deleteCustomProvider, updateCustomProvider } from "@/lib/services/custom-providers";
import { updateProviderConfiguration } from "@/lib/services/ai-provider-config";
import { setGatewayRoute, deleteGatewayRoute } from "@/lib/services/ai-gateway-routes";
import { runAiCompletion } from "@/lib/ai/runtime";
import { readAiConfig } from "@/lib/ai/runtime-config";
import { loadProviderConfigFile } from "@/lib/ai/provider-config";
import { getSelectedProviderId, setSelectedProviderId } from "@/lib/ai/platform-selection";
import { decryptProviderSecret } from "@/lib/ai/providers/secret-box";
import { conservativeAiCostUsd } from "@/lib/ai/providers";
import { executeAuthorizedTool } from "@/lib/ai/tools/executors";

const SUFFIX = Date.now().toString(36);
const PROVIDER_KEY = `rt${SUFFIX}`;
const PROVIDER_ID = `custom_${PROVIDER_KEY}`;
const DISPLAY_NAME = `Runtime Test Provider ${SUFFIX}`;
const SECRET = "sk-ionh-krayyrz-mhffxi-runtime1";
const ACTOR = { id: "test-actor", name: "Runtime Test" };

let recordId = "";
const originalFetch = globalThis.fetch;
const originalEnv = {
  AI_RUNTIME_MODE: process.env.AI_RUNTIME_MODE,
  CLOUDFLARE_AI_GATEWAY_BASE_URL: process.env.CLOUDFLARE_AI_GATEWAY_BASE_URL,
  CLOUDFLARE_AI_GATEWAY_TOKEN: process.env.CLOUDFLARE_AI_GATEWAY_TOKEN,
  AI_GATEWAY_ID: process.env.AI_GATEWAY_ID,
};

beforeAll(async () => {
  const created = await createCustomProvider(
    {
      providerKey: PROVIDER_KEY,
      displayName: DISPLAY_NAME,
      apiType: "openai_compatible",
      baseUrl: "https://mock-provider.test/v1",
      discoveryEndpoint: "/models",
      apiKey: SECRET,
    },
    ACTOR,
  );
  recordId = created.id;
  await updateCustomProvider(recordId, { selectedModel: "mock-model" }, ACTOR);
}, 120_000);

afterEach(() => {
  globalThis.fetch = originalFetch;
  for (const [key, value] of Object.entries(originalEnv)) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
});

afterAll(async () => {
  await deleteGatewayRoute({ gatewayId: "cloudflare", providerId: PROVIDER_ID }, ACTOR).catch(() => undefined);
  if (recordId) await deleteCustomProvider(recordId, ACTOR).catch(() => undefined);
  await db.aiUsageLog.deleteMany({ where: { providerId: PROVIDER_ID } }).catch(() => undefined);
  await db.systemLog.deleteMany({ where: { message: { contains: DISPLAY_NAME } } }).catch(() => undefined);
  await db.$disconnect();
});

type CapturedCall = { url: string; headers: Headers; body: Record<string, unknown> };

function mockCompletion(flavor: "openai" | "anthropic", response: Record<string, unknown> = {}): CapturedCall[] {
  const calls: CapturedCall[] = [];
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    const headers = new Headers(init?.headers ?? {});
    const body = JSON.parse(String(init?.body ?? "{}")) as Record<string, unknown>;
    calls.push({ url, headers, body });
    const payload = flavor === "openai"
      ? { choices: [{ message: { content: "OK" } }], usage: { prompt_tokens: 2, completion_tokens: 1 }, ...response }
      : { content: [{ type: "text", text: "OK" }], usage: { input_tokens: 2, output_tokens: 1 }, ...response };
    return new Response(JSON.stringify(payload), { status: 200, headers: { "Content-Type": "application/json", "x-request-id": "req-test-123" } });
  }) as unknown as typeof fetch;
  return calls;
}

describe("custom provider runtime execution", () => {
  test("uses the encrypted key, base URL and selected model in direct mode", async () => {
    process.env.AI_RUNTIME_MODE = "dev-direct";
    const calls = mockCompletion("openai");
    const result = await runAiCompletion({ provider: PROVIDER_ID, system: "sys", prompt: "hello", operation: "test-flow" });
    expect(result.text).toBe("OK");
    expect(result.providerId).toBe(PROVIDER_ID);
    expect(result.model).toBe("mock-model");
    expect(calls).toHaveLength(1);
    expect(calls[0].url).toBe("https://mock-provider.test/v1/chat/completions");
    expect(calls[0].headers.get("authorization")).toBe(`Bearer ${SECRET}`);
    expect(calls[0].body.model).toBe("mock-model");
    expect(calls[0].body.max_tokens).toBe(2048);
    expect(result.pricingKnown).toBe(false);
    expect(conservativeAiCostUsd(1000, 1000)).toBeGreaterThan(0);
    expect(calls[0].body.messages).toEqual([
      { role: "system", content: "sys" },
      { role: "user", content: "hello" },
    ]);
    const usageMeta = JSON.parse((await db.aiUsageLog.findUniqueOrThrow({ where: { id: result.usageLogId! } })).meta ?? "{}") as Record<string, unknown>;
    expect(usageMeta).toMatchObject({
      egressMode: "direct",
      routeCategory: "direct",
      gatewayId: null,
      upstreamRequestId: "req-test-123",
      upstreamStatus: 200,
    });
    expect(typeof usageMeta.latencyMs).toBe("number");
    const stored = await db.aiCustomProvider.findUniqueOrThrow({ where: { providerKey: PROVIDER_KEY } });
    expect(stored.encryptedApiKey).toBeNull();
    const credential = await db.aiProviderCredential.findUniqueOrThrow({ where: { providerId: PROVIDER_ID } });
    expect(credential.encryptedKey.startsWith("enc:v1:")).toBe(true);
    expect(decryptProviderSecret(credential.encryptedKey)).toBe(SECRET);
  });

  test("routes through Cloudflare Gateway with provider prefix composed once", async () => {
    process.env.AI_RUNTIME_MODE = "gateway";
    process.env.CLOUDFLARE_AI_GATEWAY_BASE_URL = "https://gateway.ai.cloudflare.com/v1/acc/gw";
    process.env.CLOUDFLARE_AI_GATEWAY_TOKEN = "gw-secret-token";
    await setGatewayRoute({ gatewayId: "cloudflare", providerId: PROVIDER_ID, providerPath: "acme" }, ACTOR);
    const calls = mockCompletion("openai");
    const result = await runAiCompletion({ provider: PROVIDER_ID, system: "sys", prompt: "hello", operation: "test-gateway" });
    expect(result.text).toBe("OK");
    expect(calls[0].url).toBe("https://gateway.ai.cloudflare.com/v1/acc/gw/acme/chat/completions");
    expect(calls[0].headers.get("cf-aig-authorization")).toBe("Bearer gw-secret-token");
    expect(calls[0].headers.get("authorization")).toBe(`Bearer ${SECRET}`);
    const meta = JSON.parse((await db.aiUsageLog.findUniqueOrThrow({ where: { id: result.usageLogId! } })).meta ?? "{}") as Record<string, unknown>;
    expect(meta).toMatchObject({ gatewayId: "cloudflare", egressMode: "gateway", routeCategory: "gateway", upstreamRequestId: "req-test-123" });
  });

  test("gateway mode fails closed when the gateway is not configured", async () => {
    process.env.AI_RUNTIME_MODE = "gateway";
    delete process.env.CLOUDFLARE_AI_GATEWAY_BASE_URL;
    let called = false;
    globalThis.fetch = (async () => {
      called = true;
      return new Response("{}", { status: 200 });
    }) as unknown as typeof fetch;
    await expect(runAiCompletion({ provider: PROVIDER_ID, system: "sys", prompt: "hello", operation: "test-gateway-missing" })).rejects.toThrow("Cloudflare AI Gateway is not configured");
    expect(called).toBe(false);
  });

  test("ai_provider_update tool routes custom provider changes through the custom service", async () => {
    const before = await getSelectedProviderId();
    const ctx = { userId: "test-admin", userName: "Runtime Test", role: "ADMIN" as const };
    const authorization = { ok: true, tool: { name: "ai_provider_update" }, policy: { actorRole: "ADMIN" } } as never;
    try {
      const dry = await executeAuthorizedTool(
        authorization,
        { provider: PROVIDER_ID, model: "tool-model", baseUrl: "https://tool-provider.test/v1" },
        { ...ctx, dryRun: true },
      );
      expect(dry.summary.length).toBeGreaterThan(0);
      expect((await readAiConfig(PROVIDER_ID)).model).toBe("mock-model");

      const result = await executeAuthorizedTool(
        authorization,
        { provider: PROVIDER_ID, model: "tool-model", baseUrl: "https://tool-provider.test/v1", apiKey: "sk-tool-secret-123456789" },
        ctx,
      );
      expect(result.summary).toContain("tool-model");
      const config = await readAiConfig(PROVIDER_ID);
      expect(config.model).toBe("tool-model");
      expect(config.baseUrl).toBe("https://tool-provider.test/v1");
      expect(config.apiKey).toBe("sk-tool-secret-123456789");
      const record = await db.aiCustomProvider.findUniqueOrThrow({ where: { providerKey: PROVIDER_KEY } });
      expect(record.encryptedApiKey).toBeNull();
      const credential = await db.aiProviderCredential.findUniqueOrThrow({ where: { providerId: PROVIDER_ID } });
      expect(decryptProviderSecret(credential.encryptedKey)).toBe("sk-tool-secret-123456789");
      expect(await getSelectedProviderId()).toBe(PROVIDER_ID);
    } finally {
      await setSelectedProviderId(before);
    }
  });

  test("runs the Anthropic protocol with x-api-key and messages path", async () => {
    process.env.AI_RUNTIME_MODE = "dev-direct";
    await updateCustomProvider(recordId, { apiType: "anthropic_compatible", baseUrl: "https://mock-provider.test/v1", apiKey: SECRET }, ACTOR);
    const calls = mockCompletion("anthropic");
    const config = await readAiConfig(PROVIDER_ID);
    expect(config.flavor).toBe("anthropic");
    expect(config.preset.chatPath).toBe("messages");
    const result = await runAiCompletion({ provider: PROVIDER_ID, system: "sys", prompt: "hello", operation: "test-anthropic" });
    expect(result.text).toBe("OK");
    expect(calls[0].url).toBe("https://mock-provider.test/v1/messages");
    expect(calls[0].headers.get("x-api-key")).toBe(SECRET);
    expect(calls[0].headers.get("anthropic-version")).toBe("2023-06-01");
  });

  test("concurrent updates to different fields both persist", async () => {
    await updateCustomProvider(recordId, { apiType: "openai_compatible", baseUrl: "https://masked.example/v1", selectedModel: "masked" }, ACTOR);
    await Promise.all([
      updateCustomProvider(recordId, { selectedModel: "race-model" }, ACTOR),
      updateCustomProvider(recordId, { baseUrl: "https://masked.example/v2" }, ACTOR),
    ]);
    const config = await readAiConfig(PROVIDER_ID);
    expect(config.model).toBe("race-model");
    expect(config.baseUrl).toBe("https://masked.example/v2");
  });

  test("native Cloudflare Workers AI preset dispatches to native adapter with native-direct egress", async () => {
    const providerId = "cloudflare-workers-ai";
    const previousConfig = await db.aiProviderConfig.findUnique({ where: { providerId } });
    const previousCredential = await db.aiProviderCredential.findUnique({ where: { providerId } });
    const previousGatewayEnv = {
      mode: process.env.AI_RUNTIME_MODE,
      base: process.env.CLOUDFLARE_AI_GATEWAY_BASE_URL,
      token: process.env.CLOUDFLARE_AI_GATEWAY_TOKEN,
    };
    process.env.AI_RUNTIME_MODE = "gateway";
    process.env.CLOUDFLARE_AI_GATEWAY_BASE_URL = "https://gateway.ai.cloudflare.com/v1/acc/gw";
    process.env.CLOUDFLARE_AI_GATEWAY_TOKEN = "gw-secret-token";
    const calls: { url: string; headers: Headers }[] = [];
    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
      calls.push({ url, headers: new Headers(init?.headers ?? {}) });
      return new Response(
        JSON.stringify({ success: true, result: { response: "OK", usage: { prompt_tokens: 2, completion_tokens: 1 } } }),
        { status: 200, headers: { "Content-Type": "application/json", "cf-ray": "ray-native-1" } },
      );
    }) as unknown as typeof fetch;
    try {
      await updateProviderConfiguration(providerId, {
        baseUrl: "https://cf-native.example/accounts/acc/ai/run",
        apiKey: "cf-native-token",
        selectedModel: "@cf/meta/llama-3.1-8b-instruct",
      }, ACTOR);
      const result = await runAiCompletion({ provider: providerId, system: "sys", prompt: "hi", operation: "test-native" });
      expect(result.text).toBe("OK");
      expect(calls[0].url).toBe("https://cf-native.example/accounts/acc/ai/run/@cf/meta/llama-3.1-8b-instruct");
      expect(calls[0].headers.get("authorization")).toBe("Bearer cf-native-token");
      expect(calls[0].headers.get("cf-aig-authorization")).toBeNull();
      const meta = JSON.parse((await db.aiUsageLog.findUniqueOrThrow({ where: { id: result.usageLogId! } })).meta ?? "{}") as Record<string, unknown>;
      expect(meta).toMatchObject({ egressMode: "direct", routeCategory: "native_direct", gatewayId: null, upstreamRequestId: "ray-native-1" });
    } finally {
      if (previousConfig) {
        await db.aiProviderConfig.upsert({ where: { providerId }, update: previousConfig, create: previousConfig }).catch(() => undefined);
      } else {
        await db.aiProviderConfig.deleteMany({ where: { providerId } }).catch(() => undefined);
      }
      if (previousCredential) {
        await db.aiProviderCredential.upsert({ where: { providerId }, update: previousCredential, create: previousCredential }).catch(() => undefined);
      } else {
        await db.aiProviderCredential.deleteMany({ where: { providerId } }).catch(() => undefined);
      }
      await db.aiModelCatalogue.deleteMany({ where: { providerKey: providerId } }).catch(() => undefined);
      await db.aiUsageLog.deleteMany({ where: { providerId, operation: "test-native" } }).catch(() => undefined);
      for (const [key, value] of Object.entries({
        AI_RUNTIME_MODE: previousGatewayEnv.mode,
        CLOUDFLARE_AI_GATEWAY_BASE_URL: previousGatewayEnv.base,
        CLOUDFLARE_AI_GATEWAY_TOKEN: previousGatewayEnv.token,
      })) {
        if (value === undefined) delete process.env[key];
        else process.env[key] = value;
      }
    }
  });

  test("failed completion records redacted ledger error category", async () => {
    process.env.AI_RUNTIME_MODE = "dev-direct";
    globalThis.fetch = (async () => new Response(
      JSON.stringify({ error: { message: "invalid key for https://mock-provider.test/v1 with sk-leak-should-not-persist" } }),
      { status: 401, headers: { "Content-Type": "application/json", "x-request-id": "req-err-1" } },
    )) as unknown as typeof fetch;
    const operation = `test-error-${Date.now()}`;
    await expect(runAiCompletion({ provider: PROVIDER_ID, system: "sys", prompt: "hello", operation })).rejects.toThrow("HTTP 401");
    const row = await db.aiUsageLog.findFirstOrThrow({ where: { providerId: PROVIDER_ID, operation } });
    const meta = JSON.parse(row.meta ?? "{}") as Record<string, unknown>;
    expect(meta).toMatchObject({ errorCategory: "auth", retryable: false, egressMode: "direct", routeCategory: "direct" });
    expect(row.errorMessage ?? "").not.toContain("https://mock-provider.test");
    expect(row.errorMessage ?? "").not.toContain("sk-leak-should-not-persist");
  });

  test("unreadable credential fails closed and reports an admin action", async () => {
    const stored = await db.aiProviderCredential.findUniqueOrThrow({ where: { providerId: PROVIDER_ID } });
    await updateCustomProvider(recordId, { apiKey: "sk-msvy-ktkqrau-tzrllf-agxpgxc7" }, ACTOR);
    const valid = await db.aiProviderCredential.findUniqueOrThrow({ where: { providerId: PROVIDER_ID } });
    try {
      await db.aiProviderCredential.update({ where: { providerId: PROVIDER_ID }, data: { encryptedKey: "enc:v1:broken" } });
      const config = await readAiConfig(PROVIDER_ID);
      expect(config.apiKey).toBe("");
      expect(config.missing).toContain("API key");
      const { file } = await loadProviderConfigFile();
      expect(file.providers[PROVIDER_ID]?.connection.message).toContain("replace the API key");
    } finally {
      await db.aiProviderCredential.update({
        where: { providerId: PROVIDER_ID },
        data: { encryptedKey: valid.encryptedKey, keyVersion: stored.keyVersion },
      });
    }
  });
});
