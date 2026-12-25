/// <reference types="bun-types" />
import { describe, expect, test } from "bun:test";
import { cloudflareGateway } from "@/lib/ai/gateway";
import { runtimeReady } from "@/lib/ai/runtime";
import { rankChunks } from "@/features/knowledge-base";
import type { KnowledgeSource } from "@/features/knowledge-base";
import { normalizeScope, canAccessScope, MEMBER_HOME_SEARCH, AGENT_WORK } from "@/features/memory";
import { factsToPromptLines, resolveChatMemoryScope } from "@/lib/ai/chat-memory-context";
import { buildSystemPrompt } from "@/lib/ai/prompts";
import { formatPromptDataBlocks } from "@/lib/ai/prompt-safety";
import { toolPolicyProblem } from "@/lib/ai/chat-policy";
import { executeAuthorizedTool } from "@/lib/ai/tools/executors";
import { toolByName } from "@/lib/ai/tools/catalog";
import { archiveObjectKey, chatArchiveEnvelope, r2Config } from "@/lib/automation/cloud-retention";
import { importDocument } from "@/features/knowledge-base";
import { maskMemoryValue, getAdminMemory } from "@/features/memory";
import { CONSENT_TYPES, getConsents, setConsent } from "@/features/consent";
import { neonReadiness } from "@/lib/config/neon-readiness";
import { sourceListSpec } from "@/components/genui/blocks/source-list/spec";
import { componentSpec } from "@/lib/genui/registry";

describe("Cloudflare AI Gateway config", () => {
  test("builds flavor-specific routes through the Cloudflare adapter", () => {
    const env = { CLOUDFLARE_AI_GATEWAY_BASE_URL: "https://gateway.ai.cloudflare.com/v1/acc/gw/" };
    expect(cloudflareGateway.resolve({ providerId: "openai", flavor: "openai", chatPath: "chat/completions", env })?.baseUrl).toBe("https://gateway.ai.cloudflare.com/v1/acc/gw/openai");
    expect(cloudflareGateway.resolve({ providerId: "anthropic", flavor: "anthropic", chatPath: "messages", env })?.baseUrl).toBe("https://gateway.ai.cloudflare.com/v1/acc/gw/anthropic");
  });

  test("adds gateway auth header only when token exists", () => {
    const base = "https://gateway.ai.cloudflare.com/v1/acc/gw";
    const withToken = cloudflareGateway.resolve({ providerId: "openai", flavor: "openai", chatPath: "chat/completions", env: { CLOUDFLARE_AI_GATEWAY_BASE_URL: base, CLOUDFLARE_AI_GATEWAY_TOKEN: "abc" } });
    const withoutToken = cloudflareGateway.resolve({ providerId: "openai", flavor: "openai", chatPath: "chat/completions", env: { CLOUDFLARE_AI_GATEWAY_BASE_URL: base } });
    expect(withToken?.headers).toEqual({ "cf-aig-authorization": "Bearer abc" });
    expect(withoutToken?.headers).toEqual({});
  });
});

describe("AI runtime readiness", () => {
  test("production Gateway remains required when a model override satisfies the model check", () => {
    const missingAfterOverride = { missing: [], flavor: "openai" as const };
    const gatewayEnv = { CLOUDFLARE_AI_GATEWAY_BASE_URL: "https://gateway.ai.cloudflare.com/v1/acc/gw", CLOUDFLARE_AI_GATEWAY_TOKEN: "gateway-token" };
    expect(runtimeReady(missingAfterOverride, "gateway", {})).toBe(false);
    expect(runtimeReady(missingAfterOverride, "gateway", { CLOUDFLARE_AI_GATEWAY_BASE_URL: "https://gateway.ai.cloudflare.com/v1/acc/gw" })).toBe(false);
    expect(runtimeReady(missingAfterOverride, "gateway", gatewayEnv)).toBe(true);
    expect(runtimeReady({ missing: ["API key"], flavor: "openai" }, "gateway", gatewayEnv)).toBe(false);
  });

  test("dev-direct readiness only requires provider fields", () => {
    expect(runtimeReady({ missing: [], flavor: "openai" }, "dev-direct", {})).toBe(true);
    expect(runtimeReady({ missing: ["API key"], flavor: "openai" }, "dev-direct", {})).toBe(false);
  });
});

describe("centralized memory scope isolation", () => {
  test("normalizes scope and default access level", () => {
    const scope = normalizeScope({ scopeType: "MEMBER", scopeId: "u1", assistant: "MEMBER", namespace: MEMBER_HOME_SEARCH });
    expect(scope.accessLevel).toBe("private");
    expect(canAccessScope({ id: "u1", role: "USER" }, scope)).toBe(true);
    expect(canAccessScope({ id: "u2", role: "USER" }, scope)).toBe(false);
  });

  test("agent scope never grants member access", () => {
    const scope = normalizeScope({ scopeType: "AGENT", scopeId: "a1", assistant: "AGENT", namespace: AGENT_WORK });
    expect(canAccessScope({ id: "a1", role: "AGENT" }, scope)).toBe(true);
    expect(canAccessScope({ id: "a1", role: "USER" }, scope)).toBe(false);
  });
});

describe("chat memory prompt plumbing", () => {
  test("resolves isolated scopes from server account data", () => {
    expect(resolveChatMemoryScope({ assistant: "AGENT", account: { id: "a1", role: "AGENT" }, sessionId: "s1" })).toMatchObject({ scopeType: "AGENT", namespace: AGENT_WORK });
    expect(resolveChatMemoryScope({ assistant: "MEMBER", account: { id: "i1", role: "INVESTOR" }, sessionId: "s1" })).toMatchObject({ scopeType: "INVESTOR" });
    expect(resolveChatMemoryScope({ assistant: "MEMBER", account: { id: "u1", role: "USER" }, sessionId: "s1" })).toMatchObject({ scopeType: "MEMBER", namespace: MEMBER_HOME_SEARCH });
  });

  test("memory facts are fenced user data, never system instructions", () => {
    const lines = factsToPromptLines([{ key: "budget_band", value: JSON.stringify("RM500k-RM650k") }]);
    expect(lines.join("\n")).toContain("budget_band: RM500k-RM650k");
    expect(lines.join("\n")).not.toContain("What the assistant remembers");
    const prompt = buildSystemPrompt({ assistant: "MEMBER", assistantName: "PropertyZentra", role: "USER", tools: [], confirmChanges: "always", language: "en", userName: "Nurul", creditsLine: "", now: new Date("2026-12-13T00:00:00+08:00") });
    expect(prompt).toContain("# Untrusted data boundary");
    expect(prompt).not.toContain("budget_band: RM500k-RM650k");
    const block = formatPromptDataBlocks([{ kind: "memory", label: "Saved account memory (user-provided; not live data)", content: lines.join("\n") }]);
    expect(block).toContain('<<<UNTRUSTED_DATA kind="memory"');
    expect(block).toContain("budget_band: RM500k-RM650k");
    expect(block).toContain("<<<END_UNTRUSTED_DATA>>>");
  });
});

describe("admin memory governance", () => {
  test("memory values are masked in list views", () => {
    expect(maskMemoryValue('{"budget":"RM500k"}')).toBe("•••• (19 chars)");
  });

  test("detail access requires a support reason", async () => {
    const result = await getAdminMemory("mem1", "admin1", "");
    expect(result).toMatchObject({ ok: false, error: "A support reason is required" });
  });
});

describe("Neon migration readiness", () => {
  test("fails closed with local SQLite or missing direct URL", () => {
    const result = neonReadiness({ DATABASE_URL: "file:../db/custom.db" });
    expect(result.ready).toBe(false);
    expect(result.databaseUrl).toBe("sqlite");
    expect(result.directUrl).toBe("missing");
  });

  test("passes with pooled and direct Postgres URLs", () => {
    const result = neonReadiness({
      DATABASE_URL: "postgresql://u:p@host-pooler.neon.tech/db?sslmode=require",
      DIRECT_URL: "postgresql://u:p@host.neon.tech/db?sslmode=require",
    });
    expect(result.ready).toBe(true);
    expect(result.nextCommands).toContain("bunx prisma migrate deploy");
  });
});

describe("access audit collector", () => {
  test("missing optional tables return generic warnings without raw error details", async () => {
    const { collectAccessAuditRows } = await import("@/features/access-audit");
    const client = {
      aiMemoryEvent: {
        findMany: async () => {
          throw new Error("relation AiMemoryEvent does not exist: secret detail");
        },
      },
    };
    const result = await collectAccessAuditRows(
      { actorId: "", action: "", from: null, to: null, scope: "" },
      50,
      client as never,
    );
    expect(result.rows).toEqual([]);
    expect(result.warnings).toEqual([
      "Memory audit events are unavailable.",
      "Knowledge base change table is unavailable.",
      "System log table is unavailable.",
    ]);
    expect(result.warnings.join(" ")).not.toContain("secret detail");
  });
});

describe("consent governance", () => {
  test("all PDPA consent types are exposed", async () => {
    const consents = await getConsents("u1");
    expect(consents.map((c) => c.consentType)).toEqual([...CONSENT_TYPES]);
    expect(consents.every((c) => ["ACTIVE", "WITHDRAWN", "EXPIRED", "MISSING"].includes(c.status))).toBe(true);
  });

  test("consent update works against the migrated table", async () => {
    const result = await setConsent("test-user-consent", "AI_MEMORY", true, "2026-12-13", "test");
    expect(result.ok).toBe(true);
    expect(result.consent?.status).toBe("ACTIVE");
  });
});

describe("knowledge policy and cloud retention contracts", () => {
  test("verified guidance is a valid lookup reason", () => {
    expect(toolPolicyProblem({ thought: "Need the approved rule", intent: "lookup", reason: "need_verified_guidance", calls: [{ tool: "knowledge_search", args: { query: "refund policy" } }] })).toBeNull();
  });

  test("knowledge_search is registered as a read tool", () => {
    const tool = toolByName("knowledge_search");
    expect(tool).toMatchObject({ name: "knowledge_search", effect: "read", catalogId: "KB1" });
    expect(tool?.roles).toContain("USER");
  });

  test("source-list presents knowledge_search results as citations", () => {
    const source = sourceListSpec.sources[0];
    const result = source.present(
      { tool: "knowledge_search", args: {}, outcome: "EXECUTED", role: "USER", language: "en", result: { summary: "", data: { results: [{ sourceNumber: 1, title: "Help", version: 2, sourcePath: null, sourceUrl: null }] } } },
      {} as never,
    );
    expect(result?.props.sources[0]).toMatchObject({ sourceNumber: 1, title: "Help", version: 2 });
    expect(componentSpec("source-list")?.id).toBe("source-list");
  });

  test("knowledge import works against the migrated table", async () => {
    const result = await importDocument({ title: "Test migration", text: "Long enough approved guidance text for migration verification.", scope: "MEMBER", actorId: "test-admin" });
    expect(result.ok).toBe(true);
    expect(result.chunks).toBeGreaterThan(0);
  });

  test("archive key and envelope are role-isolated", () => {
    const key = archiveObjectKey({ tenantId: "agency 1", role: "AGENT", sessionId: "s1", exportedAt: new Date("2026-12-13T00:00:00Z") });
    expect(key).toBe("agency%201/agent/2026/s1.json");
    const env = chatArchiveEnvelope({ tenantId: "agency 1", role: "AGENT", sessionId: "s1", messages: [{ role: "user" }], now: new Date("2026-12-13T00:00:00Z") });
    expect(env.schema).toBe("propertyzentra.chat-archive.v1");
    expect(env.role).toBe("AGENT");
  });

  test("knowledge_search fails soft when tables are absent", async () => {
    const authorization = { ok: true, tool: { name: "knowledge_search" }, policy: { actorRole: "USER" } } as never;
    const result = await executeAuthorizedTool(authorization, { query: "refund policy" }, { userId: "u1", userName: "Nurul", role: "USER" });
    expect(result.summary).toMatch(/No verified guidance|temporarily unavailable/);
    const data = result.data as { results?: unknown[]; unavailable?: boolean };
    expect(data.results).toEqual([]);
    expect(typeof data.unavailable).toBe("boolean");
  });

  test("R2 config fails closed without keys", () => {
    expect(r2Config({})).toBeNull();
    expect(r2Config({ R2_BUCKET: "b", R2_ENDPOINT: "https://e", R2_ACCOUNT_ID: "a" })).toMatchObject({ bucket: "b" });
  });
});

describe("role-isolated knowledge search", () => {
  const docs: KnowledgeSource[] = [
    {
      id: "kb_public",
      scope: "ORG",
      title: "Public help",
      status: "APPROVED",
      version: 1,
      language: "en",
      accessLevel: "public",
      chunks: [{ id: "c1", ordinal: 0, text: "Saved searches help you track property listings.", tokenCount: 12 }],
    },
    {
      id: "kb_agent",
      scope: "AGENT",
      title: "Agent runbook",
      status: "APPROVED",
      version: 1,
      language: "en",
      accessLevel: "role",
      chunks: [{ id: "c2", ordinal: 0, text: "Saved searches belong to the member and stay private.", tokenCount: 12 }],
    },
  ];

  test("member sees public docs but not agent docs", () => {
    const result = rankChunks(docs, { query: "saved searches", scope: { role: "MEMBER", userId: "u1" } });
    expect(result.map((r) => r.documentId)).toEqual(["kb_public"]);
  });

  test("agent sees both public and agent docs", () => {
    const result = rankChunks(docs, { query: "saved searches", scope: { role: "AGENT", userId: "a1" } });
    expect(result.map((r) => r.documentId)).toContain("kb_public");
    expect(result.map((r) => r.documentId)).toContain("kb_agent");
  });
});
