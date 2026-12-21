/**
 * [INPUT]: depends on real Prisma DB, custom provider service, provider config store and runtime completion with mocked transport fetch
 * [OUTPUT]: verifies custom provider execution in direct and Gateway modes for OpenAI and Anthropic protocols, including encryption at rest
 * [POS]: integration test for provider/gateway/runtime wiring; no external provider network call is made
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */
import { afterAll, afterEach, beforeAll, describe, expect, test } from "bun:test";
import { db } from "@/lib/core/db";
import { createCustomProvider, deleteCustomProvider, updateCustomProvider } from "@/lib/services/custom-providers";
import { runAiCompletion } from "@/lib/ai/runtime";
import { readAiConfig } from "@/lib/ai/runtime-config";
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
      baseUrl: "https://mock-provider.local/v1",
      discoveryEndpoint: "/models",
      apiKey: SECRET,
    },
    ACTOR,
  );
  recordId = created.id;
  await updateCustomProvider(recordId, { selectedModel: "mock-model", gatewayProviderPath: "" }, ACTOR);
}, 120_000);

afterEach(() => {
  globalThis.fetch = originalFetch;
  for (const [key, value] of Object.entries(originalEnv)) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
});

afterAll(async () => {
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
    return new Response(JSON.stringify(payload), { status: 200, headers: { "Content-Type": "application/json" } });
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
    expect(calls[0].url).toBe("https://mock-provider.local/v1/chat/completions");
    expect(calls[0].headers.get("authorization")).toBe(`Bearer ${SECRET}`);
    expect(calls[0].body.model).toBe("mock-model");
    expect(calls[0].body.max_tokens).toBe(2048);
    expect(result.pricingKnown).toBe(false);
    expect(conservativeAiCostUsd(1000, 1000)).toBeGreaterThan(0);
    expect(calls[0].body.messages).toEqual([
      { role: "system", content: "sys" },
      { role: "user", content: "hello" },
    ]);
    const stored = await db.aiCustomProvider.findUniqueOrThrow({ where: { providerKey: PROVIDER_KEY } });
    expect(stored.encryptedApiKey?.startsWith("enc:v1:")).toBe(true);
    expect(decryptProviderSecret(stored.encryptedApiKey)).toBe(SECRET);
  });

  test("routes through Cloudflare Gateway with provider prefix composed once", async () => {
    process.env.AI_RUNTIME_MODE = "gateway";
    process.env.CLOUDFLARE_AI_GATEWAY_BASE_URL = "https://gateway.ai.cloudflare.com/v1/acc/gw";
    process.env.CLOUDFLARE_AI_GATEWAY_TOKEN = "gw-secret-token";
    await updateCustomProvider(recordId, { gatewayProviderPath: "acme" }, ACTOR);
    const calls = mockCompletion("openai");
    const result = await runAiCompletion({ provider: PROVIDER_ID, system: "sys", prompt: "hello", operation: "test-gateway" });
    expect(result.text).toBe("OK");
    expect(calls[0].url).toBe("https://gateway.ai.cloudflare.com/v1/acc/gw/acme/chat/completions");
    expect(calls[0].headers.get("cf-aig-authorization")).toBe("Bearer gw-secret-token");
    expect(calls[0].headers.get("authorization")).toBe(`Bearer ${SECRET}`);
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
    const before = await db.setting.findUnique({ where: { key: "aiProvider" }, select: { value: true } });
    const ctx = { userId: "test-admin", userName: "Runtime Test", role: "ADMIN" as const };
    const authorization = { ok: true, tool: { name: "ai_provider_update" }, policy: { actorRole: "ADMIN" } } as never;
    try {
      const dry = await executeAuthorizedTool(
        authorization,
        { provider: PROVIDER_ID, model: "tool-model", baseUrl: "https://tool-provider.local/v1" },
        { ...ctx, dryRun: true },
      );
      expect(dry.summary.length).toBeGreaterThan(0);
      expect((await readAiConfig(PROVIDER_ID)).model).toBe("mock-model");

      const result = await executeAuthorizedTool(
        authorization,
        { provider: PROVIDER_ID, model: "tool-model", baseUrl: "https://tool-provider.local/v1", apiKey: "sk-tool-secret-123456789" },
        ctx,
      );
      expect(result.summary).toContain("tool-model");
      const config = await readAiConfig(PROVIDER_ID);
      expect(config.model).toBe("tool-model");
      expect(config.baseUrl).toBe("https://tool-provider.local/v1");
      expect(config.apiKey).toBe("sk-tool-secret-123456789");
      const record = await db.aiCustomProvider.findUniqueOrThrow({ where: { providerKey: PROVIDER_KEY } });
      expect(decryptProviderSecret(record.encryptedApiKey)).toBe("sk-tool-secret-123456789");
      const global = await db.setting.findUnique({ where: { key: "aiProvider" }, select: { value: true } });
      expect(global?.value).toBe(PROVIDER_ID);
    } finally {
      if (before) {
        await db.setting.upsert({
          where: { key: "aiProvider" },
          update: { value: before.value },
          create: { key: "aiProvider", value: before.value, group: "ai", label: "AI provider" },
        });
      } else {
        await db.setting.deleteMany({ where: { key: "aiProvider" } });
      }
    }
  });

  test("runs the Anthropic protocol with x-api-key and messages path", async () => {
    process.env.AI_RUNTIME_MODE = "dev-direct";
    await updateCustomProvider(recordId, { apiType: "anthropic_compatible", gatewayProviderPath: "", baseUrl: "https://mock-provider.local/v1", apiKey: SECRET }, ACTOR);
    const calls = mockCompletion("anthropic");
    const config = await readAiConfig(PROVIDER_ID);
    expect(config.flavor).toBe("anthropic");
    expect(config.preset.chatPath).toBe("messages");
    const result = await runAiCompletion({ provider: PROVIDER_ID, system: "sys", prompt: "hello", operation: "test-anthropic" });
    expect(result.text).toBe("OK");
    expect(calls[0].url).toBe("https://mock-provider.local/v1/messages");
    expect(calls[0].headers.get("x-api-key")).toBe(SECRET);
    expect(calls[0].headers.get("anthropic-version")).toBe("2023-06-01");
  });
});
