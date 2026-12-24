/// <reference types="bun-types" />
/**
 * [INPUT]: depends on URL safety helpers, safeFetch, wire adapters, error taxonomy, retry helper and provider strategies with mocked HTTP transport
 * [OUTPUT]: verifies DNS/redirect egress guards, no-key and strategy auth headers, native Cloudflare Workers AI adapter contract, error taxonomy and bounded retry
 * [POS]: Phase 5 contract/security tests for AI egress, native protocol and reliability without real network calls
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */
import { afterEach, describe, expect, test } from "bun:test";
import { openaiAdapter } from "@/lib/ai/adapters/openai";
import { cloudflareWorkersAiAdapter } from "@/lib/ai/adapters/cloudflare-workers-ai";
import type { AdapterArgs } from "@/lib/ai/adapters/shared";
import { classifyAiError } from "@/lib/ai/error-taxonomy";
import { withBoundedRetry } from "@/lib/ai/retry";
import { providerAuthHeaders, registerProviderStrategy } from "@/lib/ai/providers";
import {
  isPublicHttpsUrl,
  safeFetch,
  setDnsResolverForTests,
  validatePublicHttpsUrl,
  validatePublicHttpsUrlWithDns,
} from "@/lib/ai/url-safety";

const originalFetch = globalThis.fetch;

afterEach(() => {
  globalThis.fetch = originalFetch;
  setDnsResolverForTests(null);
});

function captureFetch(payload: unknown, options: { status?: number; headers?: Record<string, string> } = {}) {
  const calls: { url: string; headers: Headers; body: Record<string, unknown> | null }[] = [];
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    const body = typeof init?.body === "string" && init.body ? JSON.parse(init.body) as Record<string, unknown> : null;
    calls.push({ url, headers: new Headers(init?.headers ?? {}), body });
    return new Response(JSON.stringify(payload), {
      status: options.status ?? 200,
      headers: { "Content-Type": "application/json", ...(options.headers ?? {}) },
    });
  }) as unknown as typeof fetch;
  return calls;
}

describe("URL and DNS egress safety", () => {
  test("blocks private, loopback, link-local and metadata hostnames", () => {
    expect(isPublicHttpsUrl("https://127.0.0.1/v1")).toBe(false);
    expect(isPublicHttpsUrl("https://169.254.169.254/latest/meta-data")).toBe(false);
    expect(isPublicHttpsUrl("https://metadata.google.internal/computeMetadata/v1")).toBe(false);
    expect(isPublicHttpsUrl("https://[::1]/v1")).toBe(false);
    expect(isPublicHttpsUrl("http://api.openai.com/v1")).toBe(false);
    expect(isPublicHttpsUrl("https://api.openai.com/v1")).toBe(true);
    expect(() => validatePublicHttpsUrl("https://10.0.0.5/v1", "baseUrl")).toThrow("public https URL");
  });

  test("resolves DNS and blocks hosts resolving to private addresses", async () => {
    setDnsResolverForTests(async (hostname) => {
      if (hostname === "rebind.attacker.com") return [{ address: "10.0.0.7", family: 4 }];
      return [{ address: "93.184.216.34", family: 4 }];
    });
    await expect(validatePublicHttpsUrlWithDns("https://rebind.attacker.com/v1", "baseUrl")).rejects.toThrow("private or local");
    await expect(validatePublicHttpsUrlWithDns("https://public.vendor.com/v1", "baseUrl")).resolves.toBe("https://public.vendor.com/v1");
  });

  test("safeFetch blocks insecure redirects, POST redirects and excessive redirect hops", async () => {
    captureFetch(null, { status: 302, headers: { location: "http://insecure.example.com/v1" } });
    await expect(safeFetch("https://start.example.com/v1")).rejects.toThrow("https");

    captureFetch(null, { status: 302, headers: { location: "https://next.example.com/v1" } });
    await expect(safeFetch("https://start.example.com/v1", { method: "POST", body: "{}" })).rejects.toThrow("Redirect blocked");

    let hits = 0;
    globalThis.fetch = (async () => {
      hits += 1;
      return new Response(null, { status: 302, headers: { location: "https://loop.example.com/next" } });
    }) as unknown as typeof fetch;
    await expect(safeFetch("https://loop.example.com/start")).rejects.toThrow("Too many redirects");
    expect(hits).toBe(4);
  });
});

describe("auth strategies and native Cloudflare Workers AI adapter", () => {
  test("no-key custom endpoints omit placeholder Authorization headers", async () => {
    const calls = captureFetch({ choices: [{ message: { content: "OK" } }] });
    await openaiAdapter({
      cfg: {
        preset: { id: "custom_nokey", vendor: "Local", flavor: "openai", chatPath: "chat/completions", temperature: null },
        flavor: "openai",
        apiKey: "",
        baseUrl: "https://local-endpoint.example/v1",
        model: "local-model",
        network: false,
      } as unknown as AdapterArgs["cfg"],
      system: "sys",
      prompt: "hello",
      maxTokens: 16,
      network: false,
    });
    expect(calls[0].headers.get("authorization")).toBeNull();
  });

  test("provider strategy authHeaders can supply BYOK headers without modifying wire adapters", () => {
    registerProviderStrategy("future-byok-provider", {
      authHeaders: (apiKey) => ({ "x-byok-key": apiKey, Authorization: `Token ${apiKey}` }),
    });
    expect(providerAuthHeaders("future-byok-provider", "secret-token", "openai")).toEqual({
      "x-byok-key": "secret-token",
      Authorization: "Token secret-token",
    });
  });

  test("native Cloudflare Workers AI adapter uses /ai/run path, API token and native result shape", async () => {
    const calls = captureFetch(
      { success: true, result: { response: "OK", usage: { prompt_tokens: 3, completion_tokens: 1 } } },
      { headers: { "cf-ray": "ray-test-123" } },
    );
    const result = await cloudflareWorkersAiAdapter({
      cfg: {
        preset: { id: "cloudflare-workers-ai", vendor: "Cloudflare Workers AI", flavor: "cloudflare-workers-ai", chatPath: "", temperature: null },
        flavor: "cloudflare-workers-ai",
        apiKey: "cf-api-token",
        baseUrl: "https://api.cloudflare.com/client/v4/accounts/acc123/ai/run",
        model: "@cf/meta/llama-3.1-8b-instruct",
        network: false,
      } as unknown as AdapterArgs["cfg"],
      system: "sys",
      prompt: "hello",
      maxTokens: 32,
      temperature: 0.2,
      network: false,
    });
    expect(calls[0].url).toBe("https://api.cloudflare.com/client/v4/accounts/acc123/ai/run/@cf/meta/llama-3.1-8b-instruct");
    expect(calls[0].headers.get("authorization")).toBe("Bearer cf-api-token");
    expect(calls[0].headers.get("x-api-key")).toBeNull();
    expect(calls[0].body).toMatchObject({ max_tokens: 32, temperature: 0.2 });
    expect(calls[0].body?.messages).toEqual([
      { role: "system", content: "sys" },
      { role: "user", content: "hello" },
    ]);
    expect(result.text).toBe("OK");
    expect(result.usage).toMatchObject({ promptTokens: 3, completionTokens: 1, estimated: false });
    expect(result.meta).toMatchObject({ upstreamRequestId: "ray-test-123", upstreamStatus: 200 });
  });
});

describe("error taxonomy and bounded retry", () => {
  test("classifies canonical error categories and retryability", () => {
    expect(classifyAiError("Provider failed (HTTP 401): bad key")).toMatchObject({ category: "auth", retryable: false, status: 401 });
    expect(classifyAiError("Rate limited (HTTP 429)")).toMatchObject({ category: "rate_limit", retryable: true });
    expect(classifyAiError("Provider outage (HTTP 503)")).toMatchObject({ category: "upstream", retryable: true });
    expect(classifyAiError("Network error — did not respond within 15s (timeout)")).toMatchObject({ category: "timeout", retryable: true });
    expect(classifyAiError("Could not reach vendor — ECONNRESET")).toMatchObject({ category: "network", retryable: true });
    expect(classifyAiError("Stopped by the user")).toMatchObject({ category: "cancelled", retryable: false });
    expect(classifyAiError("Cloudflare AI Gateway is not configured")).toMatchObject({ category: "config", retryable: false });
  });

  test("withBoundedRetry retries at most the configured attempts", async () => {
    let calls = 0;
    const result = await withBoundedRetry(
      async () => {
        calls += 1;
        return { ok: false, attempt: calls };
      },
      { attempts: 2, delayMs: 0, shouldRetry: (value) => !value.ok },
    );
    expect(result).toEqual({ ok: false, attempt: 2 });
    expect(calls).toBe(2);
  });
});
