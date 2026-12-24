/// <reference types="bun-types" />
/**
 * [INPUT]: OpenAI-compatible and Anthropic adapters with mocked HTTP transport; no network or database
 * [OUTPUT]: proves both wire protocols receive the same trusted system text and normalized message history
 * [POS]: provider parity contract test for src/lib/ai/adapters/shared.ts and both adapter modules
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */
import { afterEach, describe, expect, test } from "bun:test";
import { openaiAdapter } from "@/lib/ai/adapters/openai";
import { anthropicAdapter } from "@/lib/ai/adapters/anthropic";
import { adapterMessages, type AdapterArgs } from "@/lib/ai/adapters/shared";
import { providerStrategy } from "@/lib/ai/providers";

const originalFetch = globalThis.fetch;

afterEach(() => {
  globalThis.fetch = originalFetch;
});

function mockFetch(flavor: "openai" | "anthropic"): Record<string, unknown>[] {
  const bodies: Record<string, unknown>[] = [];
  globalThis.fetch = (async (_input: RequestInfo | URL, init?: RequestInit) => {
    bodies.push(JSON.parse(String(init?.body ?? "{}")) as Record<string, unknown>);
    const payload = flavor === "openai"
      ? { choices: [{ message: { content: "OK" } }], usage: { prompt_tokens: 2, completion_tokens: 1 } }
      : { content: [{ type: "text", text: "OK" }], usage: { input_tokens: 2, output_tokens: 1 } };
    return new Response(JSON.stringify(payload), { status: 200, headers: { "Content-Type": "application/json" } });
  }) as unknown as typeof fetch;
  return bodies;
}

function args(flavor: "openai" | "anthropic"): AdapterArgs {
  return {
    cfg: {
      preset: { id: flavor === "openai" ? "openai-compatible" : "anthropic", vendor: flavor, chatPath: flavor === "openai" ? "chat/completions" : "messages" },
      flavor,
      apiKey: "test-key",
      baseUrl: "https://mock-provider.test/v1",
      model: "mock-model",
      network: false,
    } as unknown as AdapterArgs["cfg"],
    system: "TRUSTED SYSTEM PROMPT",
    prompt: "fallback prompt",
    messages: [
      { role: "assistant", content: "old assistant reply" },
      { role: "user", content: "hello" },
      { role: "user", content: '<<<UNTRUSTED_DATA kind="attachment" label="a.txt">>>\nfile text\n<<<END_UNTRUSTED_DATA>>>' },
      { role: "assistant", content: "reply" },
    ],
    maxTokens: 128,
    network: false,
  };
}

describe("provider prompt parity", () => {
  test("adapterMessages normalizes both protocols to identical roles and content", () => {
    const normalized = adapterMessages({ messages: args("openai").messages, prompt: "fallback" });
    expect(normalized).toEqual([
      { role: "user", content: 'hello\n\n<<<UNTRUSTED_DATA kind="attachment" label="a.txt">>>\nfile text\n<<<END_UNTRUSTED_DATA>>>' },
      { role: "assistant", content: "reply" },
    ]);
    expect(adapterMessages({ prompt: "only prompt" })).toEqual([{ role: "user", content: "only prompt" }]);
  });

  test("OpenAI and Anthropic requests carry the same trusted system and normalized messages", async () => {
    const openaiBodies = mockFetch("openai");
    await openaiAdapter(args("openai"));
    const anthropicBodies = mockFetch("anthropic");
    await anthropicAdapter(args("anthropic"));

    const openaiMessages = openaiBodies[0].messages as { role: string; content: string }[];
    const anthropicMessages = anthropicBodies[0].messages as { role: string; content: string }[];
    expect(openaiMessages[0]).toEqual({ role: "system", content: "TRUSTED SYSTEM PROMPT" });
    expect(anthropicBodies[0].system).toBe("TRUSTED SYSTEM PROMPT");
    expect(openaiMessages.slice(1)).toEqual(anthropicMessages);
    expect(anthropicMessages.map((message) => message.role)).toEqual(["user", "assistant"]);
    expect(anthropicMessages[0].content).toContain('<<<UNTRUSTED_DATA kind="attachment"');

    expect(providerStrategy("future-provider")).toEqual({});
  });

  test("a new provider preset needs no wire-adapter changes", async () => {
    const urls: string[] = [];
    const capture = (flavor: "openai" | "anthropic") => {
      globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
        urls.push(typeof input === "string" ? input : input instanceof URL ? input.href : input.url);
        const payload = flavor === "openai"
          ? { choices: [{ message: { content: "OK" } }] }
          : { content: [{ type: "text", text: "OK" }] };
        return new Response(JSON.stringify(payload), { status: 200, headers: { "Content-Type": "application/json" } });
      }) as unknown as typeof fetch;
    };

    capture("openai");
    await openaiAdapter({
      ...args("openai"),
      cfg: {
        ...args("openai").cfg,
        preset: { id: "future-provider", vendor: "Future", chatPath: "custom/chat/completions" },
        baseUrl: "https://future-provider.test/api",
        model: "future-model",
      } as unknown as AdapterArgs["cfg"],
    });
    expect(urls[0]).toBe("https://future-provider.test/api/custom/chat/completions");

    capture("anthropic");
    await anthropicAdapter({
      ...args("anthropic"),
      cfg: {
        ...args("anthropic").cfg,
        preset: { id: "future-anthropic", vendor: "Future Anthropic", chatPath: "v2/messages" },
        flavor: "anthropic",
        baseUrl: "https://future-anthropic.test/api",
        model: "future-model",
      } as unknown as AdapterArgs["cfg"],
    });
    expect(urls[1]).toBe("https://future-anthropic.test/api/v2/messages");
  });
});
