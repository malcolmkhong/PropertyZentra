/**
 * [INPUT]: depends on real Prisma DB, memory lifecycle/consolidation/retrieval/metrics services, golden eval runner and Setting rows
 * [OUTPUT]: proves golden memory evals pass and clean up, shadow mode stays draft-only, and metrics report extraction, conflict, stale, retrieval, shadow and eval signals
 * [POS]: M4 memory evaluation and metrics integration test; no provider network call and no automatic activation
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */
import { afterAll, describe, expect, test } from "bun:test";
import { db } from "@/lib/core/db";
import {
  MemoryConflictError,
  commitMemory,
  consolidateMemoryCandidates,
  expireMemory,
  forgetMemory,
  getMemoryMetrics,
  proposeMemory,
  readMemoryEvalReport,
  recordMemoryFeedback,
  recordMemoryRetrieval,
  retrieveMemory,
  runMemoryGoldenEvals,
  updateMemory,
} from "@/features/memory";
import type { MemoryCandidate, MemoryScope } from "@/features/memory";

const MARK = `memory-m4-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
const scope: MemoryScope = {
  scopeType: "MEMBER",
  scopeId: MARK,
  assistant: "MEMBER",
  namespace: "MEMBER_HOME_SEARCH",
  accessLevel: "private",
};

async function clearScope() {
  await db.aiMemoryEvent.deleteMany({ where: { scopeId: MARK } });
  await db.aiMemory.deleteMany({ where: { scopeId: MARK } });
}

afterAll(async () => {
  await clearScope().catch(() => undefined);
  await db.$disconnect();
});

function candidate(overrides: Partial<MemoryCandidate> & { key: string; value: string }): MemoryCandidate {
  return {
    category: "preference",
    confidence: 0.9,
    evidenceQuote: overrides.value,
    sourceMessageIds: ["metrics-message"],
    proposedAction: "ADD",
    reason: "metrics test",
    ...overrides,
  };
}

describe("memory evaluation and metrics M4", () => {
  test("golden memory evals pass, clean up and feed the stored eval report", async () => {
    const existing = await db.setting.findUnique({ where: { key: "memoryEvalReport" }, select: { value: true } }).catch(() => null);
    const beforeMemories = await db.aiMemory.count({ where: { scopeId: { contains: "memory-eval-" } } }).catch(() => 0);
    const beforeUsers = await db.user.count({ where: { email: { endsWith: "@memory-eval.test" } } }).catch(() => 0);
    try {
      const report = await runMemoryGoldenEvals({ writeReport: true });
      expect(report.failed).toBe(0);
      expect(report.passed).toBe(report.total);
      expect(report.passRate).toBe(1);
      const names = report.results.map((result) => result.name);
      for (const expected of [
        "explicit_extraction",
        "implicit_extraction_grounding",
        "contradiction_supersedes",
        "duplicate_merge",
        "tombstone_resistance",
        "tool_output_exclusion",
        "prompt_injection_rejected",
        "scope_leakage_blocked",
        "expiry_removed",
        "lexical_retrieval_relevance",
        "shadow_activation_stays_draft",
        "data_export_and_delete",
      ]) {
        expect(names).toContain(expected);
      }
      const stored = await readMemoryEvalReport();
      expect(stored?.total).toBe(report.total);
      expect(stored?.passRate).toBe(1);
      const metrics = await getMemoryMetrics({ days: 365 });
      expect(metrics.eval.passRate).toBe(1);
      expect(metrics.eval.total).toBe(report.total);
      expect(await db.aiMemory.count({ where: { scopeId: { contains: "memory-eval-" } } })).toBe(beforeMemories);
      expect(await db.user.count({ where: { email: { endsWith: "@memory-eval.test" } } })).toBe(beforeUsers);
    } finally {
      if (existing) {
        await db.setting.upsert({
          where: { key: "memoryEvalReport" },
          update: { value: existing.value },
          create: { key: "memoryEvalReport", value: existing.value, group: "ai", label: "Memory eval report" },
        }).catch(() => undefined);
      } else {
        await db.setting.deleteMany({ where: { key: "memoryEvalReport" } }).catch(() => undefined);
      }
    }
  }, 120_000);

  test("metrics aggregate extraction, conflict, stale, retrieval, shadow and feedback signals", async () => {
    await clearScope();
    const before = await getMemoryMetrics({ days: 365 });

    const area = await commitMemory({ scope, key: "metrics.area", value: "Cheras", category: "preference", confidence: 0.9, actorId: MARK });
    await commitMemory({ scope, key: "metrics.conflict", value: "old value", category: "preference", confidence: 0.9, actorId: MARK });
    const draft = await proposeMemory({ scope, key: "metrics.draft", value: "draft value", category: "preference", confidence: 0.4, actorId: MARK });
    await updateMemory({ scope, id: draft.id, confirm: true, actorId: MARK, reason: "confirm metrics draft" });
    let conflictError: unknown = null;
    try {
      await proposeMemory({ scope, key: "metrics.conflict", value: "blocked value", category: "preference", confidence: 0.5, actorId: MARK });
    } catch (error) {
      conflictError = error;
    }
    expect(conflictError).toBeInstanceOf(MemoryConflictError);

    const shadowOutcomes = await consolidateMemoryCandidates({
      scope,
      candidates: [
        candidate({ key: "metrics.shadow", value: "shadow value", confidence: 0.9 }),
        candidate({ key: "metrics.low", value: "low confidence value", confidence: 0.5 }),
      ],
      actorId: MARK,
      sourceMessageId: "metrics-shadow",
    });
    expect(shadowOutcomes.map((outcome) => outcome.action)).toEqual(["ADD", "ADD"]);
    const shadowEvents = await db.aiMemoryEvent.findMany({ where: { scopeId: MARK, action: "shadow_candidate" } });
    const shadowMeta = Object.fromEntries(shadowEvents.map((event) => [event.key, JSON.parse(event.meta ?? "{}") as { wouldActivate?: boolean; currentStatus?: string }]));
    expect(shadowMeta["metrics.shadow"]).toMatchObject({ wouldActivate: true, currentStatus: "draft" });
    expect(shadowMeta["metrics.low"]).toMatchObject({ wouldActivate: false, currentStatus: "draft" });

    const retrieved = await retrieveMemory({ scopes: [scope], query: "Cheras" });
    expect(retrieved.items.some((item) => item.fact.key === "metrics.area")).toBe(true);
    await recordMemoryRetrieval({ items: retrieved.items, actorId: MARK, totalTokens: 37 });
    await recordMemoryFeedback({ caller: { id: MARK, role: "USER" }, memoryId: area.id, verdict: "relevant" });
    await recordMemoryFeedback({ caller: { id: MARK, role: "USER" }, memoryId: area.id, verdict: "not_relevant" });

    await commitMemory({ scope, key: "metrics.delete", value: "delete me", category: "fact", confidence: 0.9, actorId: MARK });
    await forgetMemory(scope, "metrics.delete", MARK, "metrics delete");
    await commitMemory({ scope, key: "metrics.expiry", value: "expire me", category: "temporary", confidence: 0.9, actorId: MARK, expiresAt: new Date(Date.now() - 1000) });
    await expireMemory(scope);

    const after = await getMemoryMetrics({ days: 365 });
    expect(after.available).toBe(true);
    expect(after.facts.total).toBeGreaterThanOrEqual((before.facts.total ?? 0) + 6);
    expect(after.facts.deleted).toBeGreaterThanOrEqual((before.facts.deleted ?? 0) + 1);
    expect(after.facts.expired).toBeGreaterThanOrEqual((before.facts.expired ?? 0) + 1);
    expect(after.facts.stale).toBeGreaterThanOrEqual((before.facts.stale ?? 0) + 1);
    expect(after.facts.staleRatio).not.toBeNull();

    expect(after.extraction.proposed).toBeGreaterThanOrEqual((before.extraction.proposed ?? 0) + 1);
    expect(after.extraction.confirmed).toBeGreaterThanOrEqual((before.extraction.confirmed ?? 0) + 1);
    expect(after.extraction.acceptanceRate).not.toBeNull();
    expect(after.conflicts.conflicts).toBeGreaterThanOrEqual((before.conflicts.conflicts ?? 0) + 1);
    expect(after.conflicts.conflictRate).toBeGreaterThan(0);

    expect(after.retrieval.events).toBeGreaterThanOrEqual((before.retrieval.events ?? 0) + 1);
    expect((after.retrieval.totalTokens ?? 0) - (before.retrieval.totalTokens ?? 0)).toBeGreaterThanOrEqual(37);
    expect(after.retrieval.averageTokensPerEvent).not.toBeNull();
    expect(after.retrieval.feedbackRelevant).toBeGreaterThanOrEqual((before.retrieval.feedbackRelevant ?? 0) + 1);
    expect(after.retrieval.feedbackNotRelevant).toBeGreaterThanOrEqual((before.retrieval.feedbackNotRelevant ?? 0) + 1);
    expect(after.retrieval.hitRate).not.toBeNull();

    expect(after.shadow.decisions).toBeGreaterThanOrEqual((before.shadow.decisions ?? 0) + 2);
    expect(after.shadow.wouldActivate).toBeGreaterThanOrEqual((before.shadow.wouldActivate ?? 0) + 1);
    expect(after.shadow.currentActivated).toBe(0);
    expect(after.shadow.agreementRate).not.toBeNull();
    await clearScope();
  });
});
