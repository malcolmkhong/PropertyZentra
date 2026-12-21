/**
 * [INPUT]: depends on real Prisma DB, memory retrieval/feedback services, chat engine with local stub completion, chat-summary service and custom provider with mocked transport
 * [OUTPUT]: verifies query-aware layered retrieval, read-only lookup, sources/feedback metadata safety, agent/agency read rules, fenced summary/memory chat eval and rolling summary compaction
 * [POS]: M3 memory retrieval, context and feedback integration test; no external provider network call is made
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */
import { afterAll, afterEach, describe, expect, test } from "bun:test";
import { db } from "@/lib/core/db";
import {
  AGENCY_WORK,
  AGENT_WORK,
  commitMemory,
  listMemorySources,
  lookupMemory,
  recordMemoryFeedback,
  recordMemoryRetrieval,
  retrieveMemory,
  scoreMemoryFact,
} from "@/features/memory";
import type { MemoryFact, MemoryScope } from "@/features/memory";
import { ensureChatSummary, loadChatSummary, loadChatSummaryForPrompt } from "@/features/chat-summary";
import { resolveChatMemoryScope, resolveChatMemoryScopes } from "@/lib/ai/chat-memory-context";
import { runChatTurn, type ChatTurnDeps } from "@/lib/ai/chat-engine";
import { completion, turnInput } from "../../genui/fixtures/engine-stubs";
import { createCustomProvider, deleteCustomProvider, updateCustomProvider } from "@/lib/services/custom-providers";

const STAMP = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
const MARK = `memory-m3-${STAMP}`;
const AGENCY_A = `agency-a-${STAMP}`;
const AGENCY_B = `agency-b-${STAMP}`;
const AGENT_A = `agent-a-${STAMP}`;
const AGENT_B = `agent-b-${STAMP}`;
const ALL_SCOPE_IDS = [MARK, AGENCY_A, AGENCY_B, AGENT_A, AGENT_B];
const scope: MemoryScope = {
  scopeType: "MEMBER",
  scopeId: MARK,
  assistant: "MEMBER",
  namespace: "MEMBER_HOME_SEARCH",
  accessLevel: "private",
};
const caller = { id: MARK, role: "USER" as const };
const ACTOR = { id: "test-actor", name: "Memory Test" };
const originalFetch = globalThis.fetch;
const originalMode = process.env.AI_RUNTIME_MODE;

async function clearMemberMemory() {
  await db.aiMemory.deleteMany({ where: { scopeId: MARK } });
  await db.aiMemoryEvent.deleteMany({ where: { scopeId: MARK } });
}

afterEach(() => {
  globalThis.fetch = originalFetch;
  if (originalMode === undefined) delete process.env.AI_RUNTIME_MODE;
  else process.env.AI_RUNTIME_MODE = originalMode;
});

afterAll(async () => {
  const sessions = await db.chatSession.findMany({ where: { userId: MARK }, select: { id: true } }).catch(() => []);
  const sessionIds = sessions.map((row) => row.id);
  await db.chatMessage.deleteMany({ where: { sessionId: { in: sessionIds } } }).catch(() => undefined);
  await db.aiChatSummary.deleteMany({ where: { chatSessionId: { in: sessionIds } } }).catch(() => undefined);
  await db.chatSession.deleteMany({ where: { userId: MARK } }).catch(() => undefined);
  await db.aiMemory.deleteMany({ where: { scopeId: { in: ALL_SCOPE_IDS } } }).catch(() => undefined);
  await db.aiMemoryEvent.deleteMany({ where: { OR: [{ scopeId: { in: ALL_SCOPE_IDS } }, { actorId: MARK }] } }).catch(() => undefined);
  await db.aiDataConsent.deleteMany({ where: { userId: MARK } }).catch(() => undefined);
  await db.user.deleteMany({ where: { id: MARK } }).catch(() => undefined);
  await db.$disconnect();
});

describe("memory retrieval, context and feedback M3", () => {
  test("query-aware retrieval pins core facts and excludes irrelevant fresh facts within budget", async () => {
    await clearMemberMemory();
    const budget = await commitMemory({ scope, key: "home_search.budget", value: "RM 700,000", category: "preference", confidence: 0.9, actorId: MARK });
    await db.aiMemory.update({ where: { id: budget.id }, data: { useCount: 2, lastUsedAt: new Date() } });
    await commitMemory({ scope, key: "home_search.areas", value: "Cheras", category: "preference", confidence: 0.9, actorId: MARK });
    await commitMemory({ scope, key: "home_search.parking", value: "covered", category: "fact", confidence: 0.9, actorId: MARK });

    const result = await retrieveMemory({ scopes: [scope], query: "Find condos in Cheras under RM 700,000", tokenCap: 120 });
    const areas = result.items.find((item) => item.fact.key === "home_search.areas");
    const budgetItem = result.items.find((item) => item.fact.key === "home_search.budget");
    expect(areas?.layer).toBe("relevant");
    expect(budgetItem?.layer).toBe("core");
    expect(result.items.some((item) => item.fact.key === "home_search.parking")).toBe(false);
    expect(result.totalTokens).toBeLessThanOrEqual(120);
    expect(result.lines.join("\n")).toContain("Cheras");
    expect(result.lines.join("\n")).toContain("RM 700,000");
    expect(result.lines.join("\n")).not.toContain("covered");

    const now = new Date();
    const base: MemoryFact = {
      id: "score-base",
      key: "score.fact",
      value: JSON.stringify("Cheras"),
      category: "preference",
      sourceType: "user_explicit",
      confidence: 0.8,
      status: "active",
      lastUsedAt: null,
      useCount: 0,
      expiresAt: null,
      updatedAt: now.toISOString(),
      createdAt: now.toISOString(),
    };
    expect(scoreMemoryFact(base, ["cheras"], now)).toBeGreaterThan(scoreMemoryFact({ ...base, category: "temporary" }, ["cheras"], now));
  });

  test("layer-3 lookup is read-only and sources/feedback audit rows contain ids and scores only", async () => {
    await clearMemberMemory();
    const areas = await commitMemory({ scope, key: "home_search.areas", value: "Cheras", category: "preference", confidence: 0.9, actorId: MARK });
    await commitMemory({ scope, key: "home_search.parking", value: "covered", category: "fact", confidence: 0.9, actorId: MARK });
    const lookup = await lookupMemory({ scopes: [scope], query: "parking" });
    expect(lookup.map((item) => item.fact.key)).toEqual(["home_search.parking"]);
    expect(await db.aiMemoryEvent.count({ where: { scopeId: MARK, action: "retrieved" } })).toBe(0);

    const retrieved = await retrieveMemory({ scopes: [scope], query: "Which areas fit my budget?" });
    expect(retrieved.items.map((item) => item.fact.key)).toContain("home_search.areas");
    await recordMemoryRetrieval({ items: retrieved.items, actorId: MARK, chatSessionId: "session-m3" });
    const audit = await db.aiMemoryEvent.findFirstOrThrow({ where: { scopeId: MARK, action: "retrieved" } });
    expect(audit.meta).toContain(areas.id);
    expect(audit.meta).not.toContain("Cheras");
    expect(audit.meta).not.toContain("Which areas");
    expect(audit.meta).not.toContain("home_search.areas");

    const sources = await listMemorySources(caller);
    expect(sources[0].sources[0].value).toBe("Cheras");
    expect(sources[0].sources[0].why).toBe("Matched words in this message.");

    const { chatReplyMemoryMeta } = await import("@/lib/ai/chat-memory-context");
    const chipMeta = chatReplyMemoryMeta({ items: retrieved.items, totalTokens: 42 }, "summary");
    expect(chipMeta).toEqual({
      used: [{ id: areas.id, layer: "relevant", source: "private" }],
      totalTokens: 42,
      summaryUsed: true,
    });
    expect(JSON.stringify(chipMeta)).not.toContain("Cheras");
    expect(chatReplyMemoryMeta({
      items: [{ ...retrieved.items[0], scope: { ...retrieved.items[0].scope, scopeType: "AGENCY", namespace: AGENCY_WORK } }],
      totalTokens: 12,
    }, undefined)?.used[0]?.source).toBe("agency");
    expect(chatReplyMemoryMeta(undefined, undefined)).toBeNull();

    expect(await recordMemoryFeedback({ caller, memoryId: areas.id, verdict: "relevant" })).toEqual({ ok: true });
    expect(await recordMemoryFeedback({ caller, memoryId: areas.id, verdict: "not_relevant" })).toEqual({ ok: true });
    expect(await recordMemoryFeedback({ caller: { id: `${MARK}-other`, role: "USER" }, memoryId: areas.id, verdict: "relevant" })).toEqual({ ok: false, status: 404, error: "Memory record not found." });
    const feedbackRows = await db.aiMemoryEvent.findMany({ where: { scopeId: MARK, action: { startsWith: "feedback_" } } });
    expect(feedbackRows.map((row) => row.action).sort()).toEqual(["feedback_not_relevant", "feedback_relevant"]);
    for (const row of feedbackRows) {
      expect(row.meta).toContain(areas.id);
      expect(row.meta).not.toContain("Cheras");
    }
  });

  test("agent chat reads private plus same-agency scopes and never leaks across agencies or into member chats", async () => {
    const agentA: MemoryScope = { scopeType: "AGENT", scopeId: AGENT_A, assistant: "AGENT", namespace: AGENT_WORK, accessLevel: "private" };
    const agentB: MemoryScope = { scopeType: "AGENT", scopeId: AGENT_B, assistant: "AGENT", namespace: AGENT_WORK, accessLevel: "private" };
    const agencyA: MemoryScope = { scopeType: "AGENCY", scopeId: AGENCY_A, assistant: "AGENT", namespace: AGENCY_WORK, accessLevel: "agency" };
    const agencyB: MemoryScope = { scopeType: "AGENCY", scopeId: AGENCY_B, assistant: "AGENT", namespace: AGENCY_WORK, accessLevel: "agency" };
    await db.aiMemory.deleteMany({ where: { scopeId: { in: [AGENT_A, AGENT_B, AGENCY_A, AGENCY_B] } } });
    await commitMemory({ scope: agencyA, key: "agency.policy", value: "Use agency templates", category: "fact", confidence: 0.9, actorId: AGENT_A });
    await commitMemory({ scope: agentA, key: "agent.private", value: "private note from agent A", category: "fact", confidence: 0.9, actorId: AGENT_A });
    await commitMemory({ scope: agentB, key: "agent.private_b", value: "private note from agent B", category: "fact", confidence: 0.9, actorId: AGENT_B });
    await commitMemory({ scope: agencyB, key: "agency.other", value: "Other agency secret", category: "fact", confidence: 0.9, actorId: AGENT_B });

    const aScopes = resolveChatMemoryScopes({ assistant: "AGENT", account: { id: AGENT_A, role: "AGENT", agency: AGENCY_A }, sessionId: "s1" })!;
    expect(aScopes.read.map((item) => item.namespace)).toEqual([AGENT_WORK, AGENCY_WORK]);
    const aResult = await retrieveMemory({ scopes: aScopes.read, query: "agency templates private note" });
    expect(aResult.lines.join("\n")).toContain("agency.policy");
    expect(aResult.lines.join("\n")).toContain("agent.private:");
    expect(aResult.lines.join("\n")).not.toContain("agent.private_b");
    expect(aResult.lines.join("\n")).not.toContain("Other agency secret");

    const bSame = resolveChatMemoryScopes({ assistant: "AGENT", account: { id: AGENT_B, role: "AGENT", agency: AGENCY_A }, sessionId: "s2" })!;
    const bSameResult = await retrieveMemory({ scopes: bSame.read, query: "agency templates private note" });
    expect(bSameResult.lines.join("\n")).toContain("agency.policy");
    expect(bSameResult.lines.join("\n")).not.toContain("agent.private:");

    const bOther = resolveChatMemoryScopes({ assistant: "AGENT", account: { id: AGENT_B, role: "AGENT", agency: AGENCY_B }, sessionId: "s3" })!;
    const bOtherResult = await retrieveMemory({ scopes: bOther.read, query: "agency templates" });
    expect(bOtherResult.lines.join("\n")).not.toContain("agency.policy");

    const memberScopes = resolveChatMemoryScopes({ assistant: "MEMBER", account: { id: AGENT_A, role: "AGENT", agency: AGENCY_A }, sessionId: "s4" })!;
    expect(memberScopes.read.map((item) => item.namespace)).toEqual(["MEMBER_HOME_SEARCH"]);
    const memberResult = await retrieveMemory({ scopes: memberScopes.read, query: "agency templates" });
    expect(memberResult.items).toEqual([]);
  });

  test("chat-flow eval proves retrieved memory enters fenced context, changes the answer and drops irrelevant facts", async () => {
    await clearMemberMemory();
    await commitMemory({ scope, key: "home_search.areas", value: "Cheras", category: "preference", confidence: 0.9, actorId: MARK });
    await commitMemory({ scope, key: "home_search.parking", value: "covered", category: "fact", confidence: 0.9, actorId: MARK });
    const query = "Which areas should I consider for a condo?";
    const retrieved = await retrieveMemory({ scopes: [scope], query });
    expect(retrieved.lines).toContain("- home_search.areas: Cheras");
    expect(retrieved.lines.join("\n")).not.toContain("covered");

    const calls: Array<{ system: string; latest: string }> = [];
    const complete: NonNullable<ChatTurnDeps["complete"]> = async (options) => {
      const system = options.system ?? "";
      const latest = options.messages?.at(-1)?.content ?? options.prompt ?? "";
      calls.push({ system, latest });
      return completion(latest.includes("- home_search.areas: Cheras") ? "Try Cheras for your condo search." : "I do not have a saved area preference.");
    };
    const deps: ChatTurnDeps = { complete, sleep: async () => {} };
    const withMemory = await runChatTurn(turnInput({ userMessage: query, memoryLines: retrieved.lines }), deps);
    expect(withMemory.text).toContain("Cheras");
    expect(calls[0].latest).toContain('<<<UNTRUSTED_DATA kind="memory"');
    expect(calls[0].system).not.toContain("Cheras");
    expect(calls[0].latest).not.toContain("covered");

    const withoutMemory = await runChatTurn(turnInput({ userMessage: query }), deps);
    expect(withoutMemory.text).not.toContain("Cheras");
    expect(calls[1].latest).not.toContain('kind="memory"');

    const withSummary = await runChatTurn(turnInput({ userMessage: query, summaryText: "- You: asked about Cheras financing" }), deps);
    expect(withSummary.text).not.toContain("Cheras");
    expect(calls[2].latest).toContain('<<<UNTRUSTED_DATA kind="history" label="Earlier conversation summary');
    expect(calls[2].system).not.toContain("financing");
  });

  test("rolling summary replays deterministically and optional provider compaction stays provider-neutral", async () => {
    await db.user.upsert({
      where: { id: MARK },
      update: {},
      create: { id: MARK, email: `${MARK}@memory.test`, name: "Memory M3", role: "USER", status: "ACTIVE" },
    });
    for (const consentType of ["AI_PROCESSING_INTERNAL", "CROSS_BORDER_AI", "AI_PRODUCT_ANALYSIS"]) {
      await db.aiDataConsent.upsert({
        where: { userId_consentType: { userId: MARK, consentType } },
        update: { status: "ACTIVE" },
        create: { userId: MARK, consentType, status: "ACTIVE", policyVersion: "test", source: "test", grantedAt: new Date() },
      });
    }
    const session = await db.chatSession.create({ data: { userId: MARK, assistant: "MEMBER", title: "M3 summary" } });
    for (let index = 0; index < 6; index += 1) {
      await db.chatMessage.create({ data: { sessionId: session.id, role: "USER", content: index === 0 ? "Please remember that my budget is RM 650,000" : `Question ${index} about Cheras condos` } });
      await db.chatMessage.create({ data: { sessionId: session.id, role: "ASSISTANT", content: `Answer ${index} with financing notes.` } });
    }
    const deterministic = await ensureChatSummary(session.id);
    expect(deterministic?.summary).toContain("- You: Please remember that my budget is RM 650,000");
    expect(deterministic?.facts).toContain("my budget is RM 650,000");
    expect(await loadChatSummaryForPrompt(session.id)).toContain("Question 5 about Cheras condos");
    expect(deterministic).toBeTruthy();
    expect((await loadChatSummary(session.id)).summary).toBe(deterministic!.summary);

    const suffix = Math.random().toString(36).slice(2, 8);
    const providerKey = `sum${suffix}`;
    const providerId = `custom_${providerKey}`;
    const before = await db.setting.findUnique({ where: { key: "aiProvider" }, select: { value: true } });
    let providerRecordId = "";
    try {
      process.env.AI_RUNTIME_MODE = "dev-direct";
      const created = await createCustomProvider(
        { providerKey, displayName: `Summary ${suffix}`, apiType: "openai_compatible", baseUrl: "https://mock-provider.local/v1", apiKey: "sk-test-memory-extract-123" },
        ACTOR,
      );
      providerRecordId = created.id;
      await updateCustomProvider(providerRecordId, { selectedModel: "summary-model", gatewayProviderPath: "" }, ACTOR);
      await db.setting.upsert({
        where: { key: "aiProvider" },
        update: { value: providerId },
        create: { key: "aiProvider", value: providerId, group: "ai", label: "AI provider" },
      });
      const calls: string[] = [];
      globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
        calls.push(typeof input === "string" ? input : input instanceof URL ? input.href : input.url);
        const body = JSON.parse(String(init?.body ?? "{}")) as { messages?: Array<{ role?: string; content?: string }> };
        expect(body.messages?.some((message) => String(message.content ?? "").includes("Compress the conversation history"))).toBe(true);
        return new Response(
          JSON.stringify({ choices: [{ message: { content: "- Provider digest: wants Cheras financing\n- Assistant answered budget questions" } }], usage: { prompt_tokens: 20, completion_tokens: 10 } }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }) as unknown as typeof fetch;
      const compacted = await ensureChatSummary(session.id, { allowProvider: true });
      expect(compacted?.summary).toContain("Provider digest: wants Cheras financing");
      expect(calls[0]).toBe("https://mock-provider.local/v1/chat/completions");
      expect(await loadChatSummaryForPrompt(session.id)).toContain("Provider digest");
      const usage = await db.aiUsageLog.findFirst({ where: { providerId, operation: "chat:summarize" }, orderBy: { createdAt: "desc" } });
      expect(usage?.status).toBe("SUCCESS");
    } finally {
      globalThis.fetch = originalFetch;
      if (providerRecordId) await deleteCustomProvider(providerRecordId, ACTOR).catch(() => undefined);
      await db.aiUsageLog.deleteMany({ where: { providerId } }).catch(() => undefined);
      if (before) {
        await db.setting.upsert({
          where: { key: "aiProvider" },
          update: { value: before.value },
          create: { key: "aiProvider", value: before.value, group: "ai", label: "AI provider" },
        });
      } else {
        await db.setting.deleteMany({ where: { key: "aiProvider" } }).catch(() => undefined);
      }
    }
  });

  test("agent chat scope resolver keeps member assistant private and preserves legacy single-scope reads", () => {
    expect(resolveChatMemoryScope({ assistant: "AGENT", account: { id: AGENT_A, role: "AGENT", agency: AGENCY_A }, sessionId: "s" })).toMatchObject({ scopeType: "AGENT", namespace: AGENT_WORK });
    expect(resolveChatMemoryScope({ assistant: "MEMBER", account: { id: MARK, role: "USER" }, sessionId: "s" })).toMatchObject({ scopeType: "MEMBER" });
  });
});
