/// <reference types="bun-types" />
/**
 * [INPUT]: depends on gateway registry/Cloudflare adapter, provider presets, secret box and runtime readiness
 * [OUTPUT]: verification of gateway routing combinations, pluggable gateway registration, provider preset construction and credential encryption
 * [POS]: phase0 contract tests for the AI provider/gateway architecture without external network calls
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */
import { afterEach, describe, expect, test } from "bun:test";
import {
  cloudflareGateway,
  isGatewayConfigured,
  registerGateway,
  resolveGatewayRoute,
  type GatewayAdapter,
} from "@/lib/ai/gateway";
import { customProviderPresetFrom } from "@/lib/ai/providers";
import {
  decryptProviderSecret,
  encryptProviderSecret,
  isEncryptedProviderSecret,
  maskProviderSecret,
} from "@/lib/ai/providers/secret-box";
import { runtimeReady } from "@/lib/ai/runtime-config";
import { priceRows } from "@/app/(admin)/admin/settings/_components/ai-provider-section/credit-price-rows";

const CLOUDFLARE_ENV = {
  CLOUDFLARE_AI_GATEWAY_BASE_URL: "https://gateway.ai.cloudflare.com/v1/acc/gw/",
  CLOUDFLARE_AI_GATEWAY_TOKEN: "gateway-token",
};

const originalSecret = process.env.PROVIDER_KEY_ENCRYPTION_SECRET;

afterEach(() => {
  if (originalSecret === undefined) delete process.env.PROVIDER_KEY_ENCRYPTION_SECRET;
  else process.env.PROVIDER_KEY_ENCRYPTION_SECRET = originalSecret;
});

describe("Cloudflare Gateway routing matrix", () => {
  test("routes OpenAI and Anthropic presets under their protocol prefix", () => {
    const openai = cloudflareGateway.resolve({ providerId: "openai", flavor: "openai", chatPath: "chat/completions", env: CLOUDFLARE_ENV });
    expect(openai).toEqual({
      gatewayId: "cloudflare",
      baseUrl: "https://gateway.ai.cloudflare.com/v1/acc/gw/openai",
      chatPath: "chat/completions",
      headers: { "cf-aig-authorization": "Bearer gateway-token" },
    });
    const anthropic = cloudflareGateway.resolve({ providerId: "anthropic", flavor: "anthropic", chatPath: "messages", env: CLOUDFLARE_ENV });
    expect(anthropic?.chatPath).toBe("messages");
    expect(anthropic?.baseUrl).toBe("https://gateway.ai.cloudflare.com/v1/acc/gw/anthropic");
  });

  test("does not double the prefix when the preset chat path already carries it", () => {
    const google = cloudflareGateway.resolve({ providerId: "google", flavor: "openai", chatPath: "openai/chat/completions", env: CLOUDFLARE_ENV });
    expect(google?.chatPath).toBe("openai/chat/completions");
    expect(google?.baseUrl).toBe("https://gateway.ai.cloudflare.com/v1/acc/gw");
  });

  test("normalizes a base URL that already ends in a protocol suffix", () => {
    const env = { CLOUDFLARE_AI_GATEWAY_BASE_URL: "https://gateway.ai.cloudflare.com/v1/acc/gw/openai" };
    const route = cloudflareGateway.resolve({ providerId: "openai", flavor: "openai", chatPath: "chat/completions", env });
    expect(route?.baseUrl).toBe("https://gateway.ai.cloudflare.com/v1/acc/gw/openai");
    expect(route?.chatPath).toBe("chat/completions");
    expect(route?.headers).toEqual({});
  });

  test("composes custom gatewayProviderPath with the protocol chat path exactly once", () => {
    const prefixed = cloudflareGateway.resolve({
      providerId: "custom_acme",
      flavor: "openai",
      chatPath: "chat/completions",
      gatewayProviderPath: "acme",
      env: CLOUDFLARE_ENV,
    });
    expect(prefixed?.baseUrl).toBe("https://gateway.ai.cloudflare.com/v1/acc/gw");
    expect(prefixed?.chatPath).toBe("acme/chat/completions");

    const full = cloudflareGateway.resolve({
      providerId: "custom_acme",
      flavor: "openai",
      chatPath: "chat/completions",
      gatewayProviderPath: "/acme/chat/completions",
      env: CLOUDFLARE_ENV,
    });
    expect(full?.chatPath).toBe("acme/chat/completions");

    const anthropic = cloudflareGateway.resolve({
      providerId: "custom_acme",
      flavor: "anthropic",
      chatPath: "messages",
      gatewayProviderPath: "anthropic/acme",
      env: CLOUDFLARE_ENV,
    });
    expect(anthropic?.chatPath).toBe("anthropic/acme/messages");
  });
});

describe("gateway registry and readiness", () => {
  test("an unknown gateway fails closed", () => {
    expect(isGatewayConfigured({ gatewayId: "missing-gateway", env: CLOUDFLARE_ENV })).toBe(false);
    expect(runtimeReady({ missing: [], flavor: "openai", gatewayId: "missing-gateway" }, "gateway", CLOUDFLARE_ENV)).toBe(false);
    expect(resolveGatewayRoute({ providerId: "openai", flavor: "openai", chatPath: "chat/completions", gatewayId: "missing-gateway", env: CLOUDFLARE_ENV })).toBeNull();
  });

  test("a newly registered gateway is selected and used through the same interface", () => {
    const adapter: GatewayAdapter = {
      id: "test-registry-gateway",
      label: "Test Gateway",
      isConfigured: (env) => Boolean(env?.TEST_GATEWAY_URL),
      resolve: (input) => {
        const base = input.env?.TEST_GATEWAY_URL;
        if (!base) return null;
        return { gatewayId: "test-registry-gateway", baseUrl: base, chatPath: `v1/${input.chatPath}`, headers: { "x-test-gateway": "1" } };
      },
    };
    registerGateway(adapter);
    const env = { TEST_GATEWAY_URL: "https://gateway.test.local" };
    expect(isGatewayConfigured({ gatewayId: "test-registry-gateway", env })).toBe(true);
    expect(runtimeReady({ missing: [], flavor: "openai", gatewayId: "test-registry-gateway" }, "gateway", env)).toBe(true);
    expect(
      resolveGatewayRoute({
        providerId: "openai",
        flavor: "openai",
        chatPath: "chat/completions",
        gatewayId: "test-registry-gateway",
        env,
      }),
    ).toEqual({
      gatewayId: "test-registry-gateway",
      baseUrl: "https://gateway.test.local",
      chatPath: "v1/chat/completions",
      headers: { "x-test-gateway": "1" },
    });
  });

  test("Cloudflare readiness still requires provider fields", () => {
    expect(runtimeReady({ missing: ["API key"], flavor: "openai", gatewayId: "cloudflare" }, "gateway", CLOUDFLARE_ENV)).toBe(false);
    expect(runtimeReady({ missing: [], flavor: "openai", gatewayId: "cloudflare" }, "gateway", CLOUDFLARE_ENV)).toBe(true);
  });
});

describe("provider secret box", () => {
  test("encrypts at rest, decrypts back and passes legacy plaintext through", () => {
    process.env.PROVIDER_KEY_ENCRYPTION_SECRET = "test-provider-secret-at-least-16";
    const plain = "sk-test-provider-secret-1234567890";
    const encrypted = encryptProviderSecret(plain);
    expect(encrypted.startsWith("enc:v1:")).toBe(true);
    expect(encrypted.includes(plain)).toBe(false);
    expect(isEncryptedProviderSecret(encrypted)).toBe(true);
    expect(encryptProviderSecret(encrypted)).toBe(encrypted);
    expect(decryptProviderSecret(encrypted)).toBe(plain);
    expect(decryptProviderSecret("legacy-plaintext-key")).toBe("legacy-plaintext-key");
    expect(maskProviderSecret(plain)).toBe(`${plain.slice(0, 4)}…${plain.slice(-4)}`);
    expect(decryptProviderSecret("")).toBe("");
  });

  test("fails without a valid encryption secret and rejects malformed ciphertext", () => {
    process.env.PROVIDER_KEY_ENCRYPTION_SECRET = "short";
    expect(() => encryptProviderSecret("sk-new-key")).toThrow("PROVIDER_KEY_ENCRYPTION_SECRET");
    process.env.PROVIDER_KEY_ENCRYPTION_SECRET = "test-provider-secret-at-least-16";
    expect(() => decryptProviderSecret("enc:v1:bad")).toThrow("malformed");
  });
});

describe("custom provider preset construction", () => {
  test("maps OpenAI-compatible and Anthropic-compatible protocols", () => {
    const openai = customProviderPresetFrom({
      providerKey: "acme",
      displayName: "Acme AI",
      apiType: "openai_compatible",
      gatewayProviderPath: "acme",
      discoveryEndpoint: "https://api.acme.test/v1/models",
    });
    expect(openai).toMatchObject({
      id: "custom_acme",
      vendor: "Acme AI",
      flavor: "openai",
      chatPath: "chat/completions",
      requiresBaseUrl: true,
      requiresApiKey: false,
      gatewayProviderPath: "acme",
      discovery: "api",
      modelsUrl: "https://api.acme.test/v1/models",
    });

    const anthropic = customProviderPresetFrom({
      providerKey: "acme-claude",
      displayName: "Acme Claude",
      apiType: "anthropic_compatible",
      discoveryEndpoint: "/models",
    });
    expect(anthropic).toMatchObject({
      id: "custom_acme-claude",
      flavor: "anthropic",
      chatPath: "messages",
      modelsPath: "models",
      discovery: "api",
    });
  });

  test("supports providers without a discovery endpoint", () => {
    const preset = customProviderPresetFrom({ providerKey: "manual", displayName: "Manual AI", apiType: "openai_compatible" });
    expect(preset.discovery).toBe("none");
    expect(preset.modelsPath).toBeNull();
  });
});

describe("credit price rows for custom providers", () => {
  test("includes the selected model of an active custom provider", () => {
    const rows = priceRows({
      providers: {
        custom_acme: {
          hasApiKey: true,
          apiKeyMasked: "sk-a…cdef",
          baseUrl: "https://api.acme.test/v1",
          selectedModel: "acme-model",
          modelsCache: { syncedAt: null, source: null, models: [] },
          connection: { status: "not_connected", checkedAt: null, message: null },
        },
      },
      activeProviderId: "custom_acme",
      assistants: [],
      choices: [],
      typedPrices: {},
      fastSenPer1k: null,
      usdToMyr: 4.7,
      exemptRoles: [],
    });
    const row = rows.find((item) => item.ref === "custom_acme:acme-model");
    expect(row?.inUse).toBe(true);
    expect(row?.platform.senPer1k).toBeGreaterThan(0);
  });
});
