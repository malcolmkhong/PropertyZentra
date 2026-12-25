/**
 * [INPUT]: depends on real Prisma DB, custom provider service, canonical model catalog service, runtime sync/read helpers, chat engine and mocked provider HTTP transport
 * [OUTPUT]: verifies discovery sync upserts canonical catalog rows, admin controls change runtime availability/tiers/pricing, catalog tier changes affect the next chat reply, sync preserves admin controls, unavailability marking and provider deletion cleanup
 * [POS]: Phase 4 integration test for canonical model catalog wiring; no external provider network call is made
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */
import { afterAll, afterEach, beforeAll, describe, expect, test } from "bun:test";
import { db } from "@/lib/core/db";
import { createCustomProvider, deleteCustomProvider, updateCustomProvider } from "@/lib/services/custom-providers";
import { deleteGatewayRoute, setGatewayRoute } from "@/lib/services/ai-gateway-routes";
import { syncAiModels, runAiCompletion } from "@/lib/ai/runtime";
import { readAiConfig } from "@/lib/ai/runtime-config";
import { getAiConfigurationDiagnostic } from "@/lib/ai/diagnostics";
import { getSelectedProviderId, setSelectedProviderId } from "@/lib/ai/platform-selection";
import { listCatalogModels, updateCatalogModelById, getCatalogModelRuntime, isCatalogModelAllowed } from "@/lib/ai/model-catalog";
import { listModelChoices, resolveModel } from "@/lib/ai/assistants/models";
import { runChatTurn } from "@/lib/ai/chat-engine";
import type { AssistantProfile } from "@/lib/ai/assistants/types";
import { creditPriceFor } from "@/lib/payments/credits";

const SUFFIX = Date.now().toString(36);
const PROVIDER_KEY = `cat${SUFFIX}`;
const PROVIDER_ID = `custom_${PROVIDER_KEY}`;
const DISPLAY_NAME = `Catalog Test Provider ${SUFFIX}`;
const SECRET = "sk-catq-mvwlxt-zbrhfr-019283";
const ACTOR = { id: "catalog-test-actor", name: "Catalog Test" };

let recordId = "";
const originalFetch = globalThis.fetch;
const originalRuntimeMode = process.env.AI_RUNTIME_MODE;

function mockModels(models: Array<{ id: string; display_name?: string }>): string[] {
  const calls: string[] = [];
  globalThis.fetch = (async (input: RequestInfo | URL) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    calls.push(url);
    return new Response(JSON.stringify({ data: models }), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    });
  }) as unknown as typeof fetch;
  return calls;
}

async function catalogRow(modelId: string) {
  const models = await listCatalogModels();
  const row = models.find((model) => model.providerId === PROVIDER_ID && model.modelId === modelId);
  if (!row) throw new Error(`catalog row ${PROVIDER_ID}:${modelId} missing`);
  return row;
}

beforeAll(async () => {
  process.env.AI_RUNTIME_MODE = "dev-direct";
  const created = await createCustomProvider(
    {
      providerKey: PROVIDER_KEY,
      displayName: DISPLAY_NAME,
      apiType: "openai_compatible",
      baseUrl: "https://catalog-mock.test/v1",
      discoveryEndpoint: "/models",
      apiKey: SECRET,
    },
    ACTOR,
  );
  recordId = created.id;
  await updateCustomProvider(recordId, { selectedModel: "alpha-fast" }, ACTOR);
}, 120_000);

afterEach(() => {
  globalThis.fetch = originalFetch;
});

afterAll(async () => {
  globalThis.fetch = originalFetch;
  if (originalRuntimeMode === undefined) delete process.env.AI_RUNTIME_MODE;
  else process.env.AI_RUNTIME_MODE = originalRuntimeMode;
  if (recordId) await deleteCustomProvider(recordId, ACTOR).catch(() => undefined);
  await db.aiUsageLog.deleteMany({ where: { providerId: PROVIDER_ID } }).catch(() => undefined);
  await db.systemLog.deleteMany({ where: { message: { contains: DISPLAY_NAME } } }).catch(() => undefined);
  await db.$disconnect();
});

describe("canonical model catalog", () => {
  test("provider model sync upserts canonical rows and runtime model choices read the catalog", async () => {
    const calls = mockModels([
      { id: "alpha-fast", display_name: "Alpha Fast" },
      { id: "beta-strong", display_name: "Beta Strong" },
    ]);
    const result = await syncAiModels(PROVIDER_ID);
    expect(result.ok).toBe(true);
    expect(calls[0]).toContain("https://catalog-mock.test/v1/models");
    const alpha = await catalogRow("alpha-fast");
    const beta = await catalogRow("beta-strong");
    expect(alpha.displayName).toBe("Alpha Fast");
    expect(alpha.isEnabled).toBe(true);
    expect(alpha.isAvailable).toBe(true);
    expect(beta.isEnabled).toBe(true);

    const choices = await listModelChoices();
    expect(choices.some((choice) => choice.ref === `${PROVIDER_ID}:alpha-fast`)).toBe(true);
    expect(choices.some((choice) => choice.ref === `${PROVIDER_ID}:beta-strong`)).toBe(true);
  });

  test("discovery routes through active gateway when a custom provider gateway route exists", async () => {
    const original = {
      mode: process.env.AI_RUNTIME_MODE,
      base: process.env.CLOUDFLARE_AI_GATEWAY_BASE_URL,
      token: process.env.CLOUDFLARE_AI_GATEWAY_TOKEN,
    };
    process.env.AI_RUNTIME_MODE = "gateway";
    process.env.CLOUDFLARE_AI_GATEWAY_BASE_URL = "https://gateway.ai.cloudflare.com/v1/acc/gw";
    process.env.CLOUDFLARE_AI_GATEWAY_TOKEN = "gw-secret-token";
    await setGatewayRoute({ gatewayId: "cloudflare", providerId: PROVIDER_ID, providerPath: "cat-route/v1" }, ACTOR);
    try {
      const calls = mockModels([
        { id: "alpha-fast", display_name: "Alpha Fast" },
        { id: "beta-strong", display_name: "Beta Strong" },
      ]);
      const result = await syncAiModels(PROVIDER_ID);
      expect(result.ok).toBe(true);
      expect(result.egress).toMatchObject({ mode: "gateway", gatewayId: "cloudflare", routeCategory: "gateway" });
      expect(calls[0]).toContain("https://gateway.ai.cloudflare.com/v1/acc/gw/cat-route/v1/models");
    } finally {
      await deleteGatewayRoute({ gatewayId: "cloudflare", providerId: PROVIDER_ID }, ACTOR).catch(() => undefined);
      for (const [key, value] of Object.entries({
        AI_RUNTIME_MODE: original.mode,
        CLOUDFLARE_AI_GATEWAY_BASE_URL: original.base,
        CLOUDFLARE_AI_GATEWAY_TOKEN: original.token,
      })) {
        if (value === undefined) delete process.env[key];
        else process.env[key] = value;
      }
    }
  });

  test("catalog default tiers and pricing drive credit price resolution", async () => {
    const beta = await catalogRow("beta-strong");
    await updateCatalogModelById(beta.id, { isDefaultFast: true });
    const before = await creditPriceFor(`${PROVIDER_ID}:beta-strong`);
    expect(before.tier).toBe("fast");

    await updateCatalogModelById(beta.id, { isDefaultFast: false, isDefaultStrong: true });
    const after = await creditPriceFor(`${PROVIDER_ID}:beta-strong`);
    expect(after.tier).toBe("strong");
    const choices = await listModelChoices();
    expect(choices.find((choice) => choice.ref === `${PROVIDER_ID}:beta-strong`)?.tier).toBe("strong");
  });

  test("assigned roles restrict which roles can see and select a model", async () => {
    const beta = await catalogRow("beta-strong");
    await updateCatalogModelById(beta.id, { assignedRoles: "ADMIN" });
    const ref = `${PROVIDER_ID}:beta-strong`;
    expect((await listModelChoices("USER")).some((choice) => choice.ref === ref)).toBe(false);
    expect((await listModelChoices("ADMIN")).some((choice) => choice.ref === ref)).toBe(true);
    const profile = {
      key: "MEMBER",
      models: [{ ref, label: "Beta", creditSenPer1k: null }],
      defaultModel: ref,
    } as unknown as AssistantProfile;
    await expect(resolveModel(profile, { message: "hello" }, "USER")).rejects.toThrow("No AI model is assigned");
    expect((await resolveModel(profile, { message: "hello" }, "ADMIN")).model).toBe(ref);
    await updateCatalogModelById(beta.id, { assignedRoles: null });
  });

  test("disabling a model removes it from runtime choices and blocks direct execution", async () => {
    const alpha = await catalogRow("alpha-fast");
    await updateCatalogModelById(alpha.id, { isEnabled: false });
    try {
      const choices = await listModelChoices();
      expect(choices.some((choice) => choice.ref === `${PROVIDER_ID}:alpha-fast`)).toBe(false);
      expect((await catalogRow("alpha-fast")).isEnabled).toBe(false);
      const config = await readAiConfig(PROVIDER_ID);
      expect(config.missing).toContain("Model");
      expect(await isCatalogModelAllowed(PROVIDER_ID, "alpha-fast")).toBe(false);
      await expect(
        runAiCompletion({ provider: PROVIDER_ID, model: "alpha-fast", system: "sys", prompt: "hi", operation: "catalog-block" }),
      ).rejects.toThrow("disabled or unavailable");
    } finally {
      await updateCatalogModelById(alpha.id, { isEnabled: true });
    }
    expect(await isCatalogModelAllowed(PROVIDER_ID, "alpha-fast")).toBe(true);
  });

  test("configuration diagnostic reports ready state and model-unavailable issues", async () => {
    const before = await getSelectedProviderId();
    await setSelectedProviderId(PROVIDER_ID);
    try {
      const ready = await getAiConfigurationDiagnostic();
      expect(ready).toMatchObject({ ok: true, providerId: PROVIDER_ID, issues: [] });
      const alpha = await catalogRow("alpha-fast");
      await updateCatalogModelById(alpha.id, { isEnabled: false });
      try {
        const blocked = await getAiConfigurationDiagnostic();
        expect(blocked.ok).toBe(false);
        expect(blocked.issues.some((issue) => issue.code === "model_unavailable")).toBe(true);
      } finally {
        await updateCatalogModelById(alpha.id, { isEnabled: true });
      }
    } finally {
      await setSelectedProviderId(before);
    }
  });

  test("sync preserves admin controls and marks models missing from discovery unavailable", async () => {
    const beta = await catalogRow("beta-strong");
    await updateCatalogModelById(beta.id, { isEnabled: true, isDefaultStrong: true, assignedRoles: "ADMIN,AGENT" });

    mockModels([
      { id: "alpha-fast", display_name: "Alpha Fast" },
      { id: "beta-strong", display_name: "Beta Strong Updated" },
    ]);
    expect((await syncAiModels(PROVIDER_ID)).ok).toBe(true);
    const preserved = await catalogRow("beta-strong");
    expect(preserved.isDefaultStrong).toBe(true);
    expect(preserved.assignedRoles).toEqual(["ADMIN", "AGENT"]);
    expect(preserved.displayName).toBe("Beta Strong Updated");

    mockModels([{ id: "alpha-fast", display_name: "Alpha Fast" }]);
    expect((await syncAiModels(PROVIDER_ID)).ok).toBe(true);
    const missing = await catalogRow("beta-strong");
    expect(missing.isAvailable).toBe(false);
    expect(missing.isEnabled).toBe(true);
    expect(await isCatalogModelAllowed(PROVIDER_ID, "beta-strong")).toBe(false);
    const choices = await listModelChoices();
    expect(choices.some((choice) => choice.ref === `${PROVIDER_ID}:beta-strong`)).toBe(false);
    expect((await getCatalogModelRuntime(PROVIDER_ID, "beta-strong"))?.isAvailable).toBe(false);
  });

  test("catalog model tier change affects the next assistant reply without code edits", async () => {
    const alpha = await catalogRow("alpha-fast");
    const beta = await catalogRow("beta-strong");
    await updateCatalogModelById(alpha.id, { isEnabled: true, isAvailable: true, assignedRoles: null, isDefaultFast: true, isDefaultStrong: false });
    await updateCatalogModelById(beta.id, { isEnabled: true, isAvailable: true, assignedRoles: null, isDefaultFast: false, isDefaultStrong: true });

    const profile = {
      key: "ADMIN",
      enabled: true,
      name: "Catalog Reply",
      greeting: "",
      instructions: "",
      starters: [],
      tools: [],
      models: [
        { ref: `${PROVIDER_ID}:alpha-fast`, label: "Alpha Fast", creditSenPer1k: null },
        { ref: `${PROVIDER_ID}:beta-strong`, label: "Beta Strong", creditSenPer1k: null },
      ],
      defaultModel: "auto",
      maxSteps: 1,
      timeBudgetSec: 30,
      chargeCredits: false,
      confirmChanges: "when_required",
    } as AssistantProfile;
    const prompt = "Analyze and compare these two properties for investment";
    const requestedModels: string[] = [];
    globalThis.fetch = (async (_input: RequestInfo | URL, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body ?? "{}")) as { model?: string };
      requestedModels.push(String(body.model ?? ""));
      return new Response(JSON.stringify({
        choices: [{ message: { content: "Compared." } }],
        usage: { prompt_tokens: 10, completion_tokens: 5 },
      }), { status: 200, headers: { "Content-Type": "application/json" } });
    }) as unknown as typeof fetch;

    const replyModel = async () => {
      const selection = await resolveModel(profile, { message: prompt }, "ADMIN");
      const separator = selection.model.indexOf(":");
      const result = await runChatTurn({
        assistant: "ADMIN",
        profile: {
          name: profile.name,
          instructions: profile.instructions,
          tools: [],
          maxSteps: 1,
          timeBudgetSec: 30,
          confirmChanges: profile.confirmChanges,
        },
        role: "ADMIN",
        model: { provider: selection.model.slice(0, separator), model: selection.model.slice(separator + 1) },
        language: "en",
        history: [],
        userMessage: prompt,
        userId: "catalog-reply-user",
        userName: "Catalog Reply",
        sessionId: `catalog-reply-${Math.random().toString(36).slice(2)}`,
        creditsLine: "Credit billing is disabled — usage is free.",
        now: new Date("2026-12-25T00:00:00Z"),
      }, { sleep: async () => {} });
      return { selection, result };
    };

    try {
      const first = await replyModel();
      expect(first.selection.model).toBe(`${PROVIDER_ID}:beta-strong`);
      expect(first.result.model).toBe("beta-strong");
      expect(requestedModels.at(-1)).toBe("beta-strong");

      await updateCatalogModelById(alpha.id, { isDefaultFast: false, isDefaultStrong: true });
      await updateCatalogModelById(beta.id, { isDefaultFast: true, isDefaultStrong: false });
      const second = await replyModel();
      expect(second.selection.model).toBe(`${PROVIDER_ID}:alpha-fast`);
      expect(second.result.model).toBe("alpha-fast");
      expect(requestedModels.at(-1)).toBe("alpha-fast");
    } finally {
      await updateCatalogModelById(alpha.id, { isDefaultFast: false, isDefaultStrong: false, assignedRoles: null }).catch(() => undefined);
      await updateCatalogModelById(beta.id, { isDefaultFast: false, isDefaultStrong: false, assignedRoles: null }).catch(() => undefined);
    }
  });

  test("deleting a custom provider removes its catalog rows", async () => {
    const idToDelete = recordId;
    recordId = "";
    await deleteCustomProvider(idToDelete, ACTOR);
    const remaining = (await listCatalogModels()).filter((model) => model.providerId === PROVIDER_ID);
    expect(remaining).toHaveLength(0);
  });
});
