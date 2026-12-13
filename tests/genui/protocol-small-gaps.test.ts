/// <reference types="bun-types" />
/**
 * SMALL-GAPS (A:\rq-work\SMALL-GAPS-BRIEF.md) on the engine side: provider failure causes and the
 * friendly line (G14), the send throttle (G15), the daily reset time (G17), the "not advice" note
 * (G7) and the scope line / cache-friendly prompt order (G4, phase 0). The incident store and the
 * daily bonus read the DB: A:\rq-work\qa-fix-engine\gaps-check.ts on a DB copy.
 */
import { describe, expect, test } from "bun:test";
import { classifyAiFailure } from "@/lib/ai/ai-incident";
import { chatSendWait, CHAT_SEND_INTERVAL_MS } from "@/lib/ai/chat-throttle";
import { nextFreeReset } from "@/lib/payments/credits";
import { unavailableMessage, withAdviceNote } from "@/lib/ai/chat-replies";
import { buildSystemPrompt } from "@/lib/ai/prompts";
import type { ChatToolRecord } from "@/lib/ai/chat-engine";
import { runChatTurn } from "@/lib/ai/chat-engine";
import { runTurn, call, executed, specs, turnInput } from "./fixtures/engine-stubs";

describe("G14 provider failures", () => {
  test("causes from the adapters' error texts", () => {
    expect(classifyAiFailure("MiniMax request failed (HTTP 401): invalid api key")).toBe("key_rejected");
    expect(classifyAiFailure("OpenAI request failed (HTTP 429): You exceeded your current quota, please check your plan and billing")).toBe("out_of_credit");
    expect(classifyAiFailure("MiniMax request failed (HTTP 402): insufficient balance")).toBe("out_of_credit");
    expect(classifyAiFailure("MiniMax request failed (HTTP 429): rate limit exceeded")).toBe("rate_limited");
    expect(classifyAiFailure("Could not reach https://api.minimax.io/v1 — fetch failed")).toBe("provider_down");
    expect(classifyAiFailure("MiniMax request failed (HTTP 503): overloaded")).toBe("provider_down");
    expect(classifyAiFailure("missing: API key", true)).toBe("not_set_up");
  });

  test("each real outage class opens an incident", () => {
    expect(classifyAiFailure("Anthropic request failed (HTTP 403): forbidden")).toBe("key_rejected");
    expect(classifyAiFailure("MiniMax request failed (HTTP 500): internal error")).toBe("provider_down");
    expect(classifyAiFailure("MiniMax request failed (HTTP 502): bad gateway")).toBe("provider_down");
    expect(classifyAiFailure("Could not reach https://api.minimax.io/v1 — The operation timed out")).toBe("provider_down");
    expect(classifyAiFailure("Could not reach https://api.minimax.io/v1 — connect ECONNREFUSED 127.0.0.1:443")).toBe("provider_down");
    expect(classifyAiFailure("MiniMax reply was cut off: read ECONNRESET")).toBe("provider_down");
    expect(classifyAiFailure("Too many requests, slow down")).toBe("rate_limited");
  });

  test("not an outage → no incident (null)", () => {
    expect(classifyAiFailure("the provider returned an empty completion")).toBeNull();
    expect(classifyAiFailure("MiniMax returned an empty completion")).toBeNull();
    expect(classifyAiFailure("OpenAI request failed (HTTP 400): This model's maximum context length is 128000 tokens. However, your messages resulted in 131072 tokens.")).toBeNull();
    expect(classifyAiFailure("MiniMax request failed (HTTP 400): context length exceeded")).toBeNull();
    expect(classifyAiFailure("MiniMax request failed (HTTP 400): invalid params, tool_calls malformed")).toBeNull();
    expect(classifyAiFailure("Unexpected token < in JSON at position 0")).toBeNull();
    expect(classifyAiFailure("Provider error")).toBeNull();
  });

  test("the user gets the friendly line in their language, never technical text", async () => {
    expect(unavailableMessage("en")).toBe("Our AI assistant is taking a short break. This message didn't count — please try again in a few minutes.");
    expect(unavailableMessage("ms")).toContain("tidak dikira");
    expect(unavailableMessage("zh")).toContain("不计入");
    const complete = async (): Promise<never> => { throw new Error("MiniMax request failed (HTTP 401): invalid api key"); };
    const error = await runChatTurn(turnInput(), { complete, sleep: async () => {}, specs }).catch((e: unknown) => e);
    expect(error).toMatchObject({ code: "AI_UNAVAILABLE", message: unavailableMessage("en"), detail: "MiniMax request failed (HTTP 401): invalid api key" });
  });
});

describe("G15 too-fast sending", () => {
  test("one message per interval per user, with the wait left", () => {
    expect(chatSendWait("u-throttle", 1_000)).toBe(0);
    expect(chatSendWait("u-throttle", 2_000)).toBe(CHAT_SEND_INTERVAL_MS - 1_000);
    expect(chatSendWait("u-other", 2_000)).toBe(0);
    expect(chatSendWait("u-throttle", 1_000 + CHAT_SEND_INTERVAL_MS)).toBe(0);
  });
});

describe("G17 reset time", () => {
  test("the next midnight in Malaysia (UTC+8)", () => {
    expect(nextFreeReset(new Date("2026-12-08T10:20:00Z"))).toBe("2026-12-08T16:00:00.000Z");
    expect(nextFreeReset(new Date("2026-12-08T16:30:00Z"))).toBe("2026-12-09T16:00:00.000Z");
  });
});

describe("G7 not-advice note", () => {
  const read: ChatToolRecord[] = [{ tool: "bank_rates_get", title: "Loan rates", summary: "rates" }];
  test("only under loan figures and price judgements from looked-up data", () => {
    expect(withAdviceNote("About RM 1,990 a month at 3.70%.", read, "en")).toBe("About RM 1,990 a month at 3.70%.\n\n_Price comparison from listing data — not a valuation or financial advice._");
    expect(withAdviceNote("Binjai 8 is the better deal per sqft.", read, "ms")).toContain("bukan penilaian");
    expect(withAdviceNote("Three condos are for sale in Cheras.", read, "en")).toBe("Three condos are for sale in Cheras.");
    expect(withAdviceNote("About RM 1,990 a month.", [], "en")).toBe("About RM 1,990 a month.");
  });
  test("engine: added once to such an answer", async () => {
    const { result } = await runTurn([call("bank_rates_get", {}), "About RM 1,990 a month at 3.70%."], [executed({ summary: "rates" })]);
    expect(result.text.match(/not a valuation/g)).toHaveLength(1);
  });
});

describe("G4 scope and phase 0 prompt order", () => {
  const prompt = (now: Date, credits: string) => buildSystemPrompt({ assistant: "MEMBER", assistantName: "PropertyZentra", role: "USER", tools: [], confirmChanges: "always", language: "en", userName: "Nurul", creditsLine: credits, now });
  test("member scope line; what changes per message comes after the stable prefix", () => {
    const a = prompt(new Date("2026-12-08T10:00:00Z"), "This message is free (9 left).");
    const b = prompt(new Date("2026-12-08T11:07:00Z"), "This message is free (8 left).");
    expect(a).toContain("I can help with homes, prices, areas and loans in Malaysia — what are you looking for?");
    const stable = a.slice(0, a.indexOf("# Language"));
    expect(b.startsWith(stable)).toBe(true);
    expect(stable).not.toContain("Nurul");
    expect(stable).not.toContain("free (9 left)");
  });
});
