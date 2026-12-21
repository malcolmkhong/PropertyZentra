/**
 * [INPUT]: depends on Prisma `db`, memory token-cap constant, and eval report reader from ./evals
 * [OUTPUT]: exports MemoryMetrics, MEMORY_METRIC_WINDOW_DEFAULT_DAYS and getMemoryMetrics()
 * [POS]: read-only metrics layer of src/features/memory; reports null for metrics without data and stores no fact values in metadata
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */
import { db } from "@/lib/core/db";
import { MEMORY_TOKEN_CAP_DEFAULT } from "./read-memory";
import { readMemoryEvalReport } from "./evals";

export const MEMORY_METRIC_WINDOW_DEFAULT_DAYS = 30;
const MAX_WINDOW_DAYS = 365;
const EVENT_SAMPLE_LIMIT = 5000;

export type MemoryMetrics = {
  available: boolean;
  note: string | null;
  generatedAt: string;
  windowDays: number;
  facts: {
    total: number | null;
    active: number | null;
    draft: number | null;
    expired: number | null;
    superseded: number | null;
    deleted: number | null;
    stale: number | null;
    staleRatio: number | null;
    activePastExpiry: number | null;
  };
  extraction: {
    proposed: number | null;
    confirmed: number | null;
    edited: number | null;
    acceptanceRate: number | null;
  };
  conflicts: {
    conflicts: number | null;
    writes: number | null;
    conflictRate: number | null;
    tombstonesBlocked: number | null;
  };
  retrieval: {
    events: number | null;
    factsServed: number | null;
    uniqueFacts: number | null;
    averageFactsPerEvent: number | null;
    totalTokens: number | null;
    averageTokensPerEvent: number | null;
    tokenCap: number;
    sampled: boolean;
    feedbackRelevant: number | null;
    feedbackNotRelevant: number | null;
    feedbackCorrection: number | null;
    hitRate: number | null;
  };
  shadow: {
    decisions: number | null;
    wouldActivate: number | null;
    currentActivated: number | null;
    agreementRate: number | null;
    sampled: boolean;
  };
  eval: {
    ranAt: string | null;
    total: number | null;
    passed: number | null;
    failed: number | null;
    passRate: number | null;
  };
};

type RetrievalSample = { factsServed: number; uniqueFacts: number; tokenRows: number; totalTokens: number };
type ShadowSample = { decisions: number; wouldActivate: number; currentActivated: number };

function emptyMetrics(generatedAt: string, windowDays: number, note: string | null): MemoryMetrics {
  return {
    available: false,
    note,
    generatedAt,
    windowDays,
    facts: { total: null, active: null, draft: null, expired: null, superseded: null, deleted: null, stale: null, staleRatio: null, activePastExpiry: null },
    extraction: { proposed: null, confirmed: null, edited: null, acceptanceRate: null },
    conflicts: { conflicts: null, writes: null, conflictRate: null, tombstonesBlocked: null },
    retrieval: {
      events: null, factsServed: null, uniqueFacts: null, averageFactsPerEvent: null,
      totalTokens: null, averageTokensPerEvent: null, tokenCap: MEMORY_TOKEN_CAP_DEFAULT,
      sampled: false, feedbackRelevant: null, feedbackNotRelevant: null, feedbackCorrection: null, hitRate: null,
    },
    shadow: { decisions: null, wouldActivate: null, currentActivated: null, agreementRate: null, sampled: false },
    eval: { ranAt: null, total: null, passed: null, failed: null, passRate: null },
  };
}

function parseJsonObject(raw: string | null): Record<string, unknown> | null {
  if (!raw) return null;
  try {
    const parsed: unknown = JSON.parse(raw);
    return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? (parsed as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

function parseRetrievalSample(rows: readonly { meta: string | null }[]): RetrievalSample {
  const ids = new Set<string>();
  let factsServed = 0;
  let tokenRows = 0;
  let totalTokens = 0;
  for (const row of rows) {
    const meta = parseJsonObject(row.meta);
    if (!meta) continue;
    if (Array.isArray(meta.items)) {
      for (const item of meta.items) {
        if (!item || typeof item !== "object") continue;
        const id = (item as { id?: unknown }).id;
        if (typeof id === "string") {
          factsServed += 1;
          ids.add(id);
        }
      }
    }
    if (typeof meta.totalTokens === "number" && Number.isFinite(meta.totalTokens) && meta.totalTokens >= 0) {
      tokenRows += 1;
      totalTokens += meta.totalTokens;
    }
  }
  return { factsServed, uniqueFacts: ids.size, tokenRows, totalTokens };
}

function parseShadowSample(rows: readonly { meta: string | null }[]): ShadowSample {
  let decisions = 0;
  let wouldActivate = 0;
  let currentActivated = 0;
  for (const row of rows) {
    const meta = parseJsonObject(row.meta);
    if (!meta) continue;
    decisions += 1;
    if (meta.wouldActivate === true) wouldActivate += 1;
    if (meta.currentStatus === "active") currentActivated += 1;
  }
  return { decisions, wouldActivate, currentActivated };
}

/** Aggregate memory quality, retrieval, shadow-mode and eval metrics for admin governance. */
export async function getMemoryMetrics(options: { days?: number; now?: Date } = {}): Promise<MemoryMetrics> {
  const now = options.now ?? new Date();
  const generatedAt = now.toISOString();
  const rawDays = typeof options.days === "number" && Number.isFinite(options.days) ? Math.floor(options.days) : MEMORY_METRIC_WINDOW_DEFAULT_DAYS;
  const windowDays = Math.max(1, Math.min(MAX_WINDOW_DAYS, rawDays));
  const from = new Date(now.getTime() - windowDays * 24 * 60 * 60 * 1000);
  const memory = db.aiMemory;
  const events = db.aiMemoryEvent;
  if (!memory || !events) return emptyMetrics(generatedAt, windowDays, "The AI memory tables are not available in this database.");

  try {
    const eventWhere = { createdAt: { gte: from } };
    const [total, statusGroups, activePastExpiry, liveActive, actionGroups, retrievalRows, shadowRows] = await Promise.all([
      memory.count(),
      memory.groupBy({ by: ["status"], _count: { _all: true } }),
      memory.count({ where: { status: "active", expiresAt: { lte: now } } }),
      memory.count({ where: { status: "active", OR: [{ expiresAt: null }, { expiresAt: { gt: now } }] } }),
      events.groupBy({ by: ["action"], where: eventWhere, _count: { _all: true } }),
      events.findMany({ where: { ...eventWhere, action: "retrieved" }, orderBy: { createdAt: "desc" }, take: EVENT_SAMPLE_LIMIT, select: { meta: true } }),
      events.findMany({ where: { ...eventWhere, action: "shadow_candidate" }, orderBy: { createdAt: "desc" }, take: EVENT_SAMPLE_LIMIT, select: { meta: true } }),
    ]);

    const statusCount = (status: string): number => statusGroups.find((group) => group.status === status)?._count._all ?? 0;
    const actionCount = (action: string): number => actionGroups.find((group) => group.action === action)?._count._all ?? 0;

    const expired = statusCount("expired");
    const superseded = statusCount("superseded");
    const deleted = statusCount("deleted");
    const stale = expired + superseded + activePastExpiry;
    const staleBase = liveActive + stale;

    const proposed = actionCount("proposed");
    const confirmed = actionCount("confirmed");
    const edited = actionCount("edited");
    const acceptanceBase = proposed + confirmed;
    const conflicts = actionCount("proposed_conflict");
    const writeAttempts = conflicts + proposed + confirmed + actionCount("committed");

    const retrievedTotal = actionCount("retrieved");
    const retrievalSample = parseRetrievalSample(retrievalRows);
    const feedbackRelevant = actionCount("feedback_relevant");
    const feedbackNotRelevant = actionCount("feedback_not_relevant");
    const feedbackBase = feedbackRelevant + feedbackNotRelevant;

    const shadowSample = parseShadowSample(shadowRows);
    const evalReport = await readMemoryEvalReport();

    return {
      available: true,
      note: null,
      generatedAt,
      windowDays,
      facts: {
        total,
        active: liveActive,
        draft: statusCount("draft"),
        expired,
        superseded,
        deleted,
        stale,
        staleRatio: staleBase > 0 ? stale / staleBase : null,
        activePastExpiry,
      },
      extraction: {
        proposed,
        confirmed,
        edited,
        acceptanceRate: acceptanceBase > 0 ? confirmed / acceptanceBase : null,
      },
      conflicts: {
        conflicts,
        writes: writeAttempts,
        conflictRate: writeAttempts > 0 ? conflicts / writeAttempts : null,
        tombstonesBlocked: actionCount("consolidation_blocked"),
      },
      retrieval: {
        events: retrievedTotal,
        factsServed: retrievalSample.factsServed,
        uniqueFacts: retrievalSample.uniqueFacts,
        averageFactsPerEvent: retrievalRows.length > 0 ? retrievalSample.factsServed / retrievalRows.length : null,
        totalTokens: retrievalSample.tokenRows > 0 ? retrievalSample.totalTokens : null,
        averageTokensPerEvent: retrievalSample.tokenRows > 0 ? retrievalSample.totalTokens / retrievalSample.tokenRows : null,
        tokenCap: MEMORY_TOKEN_CAP_DEFAULT,
        sampled: retrievedTotal > retrievalRows.length,
        feedbackRelevant,
        feedbackNotRelevant,
        feedbackCorrection: actionCount("feedback_correction"),
        hitRate: feedbackBase > 0 ? feedbackRelevant / feedbackBase : null,
      },
      shadow: {
        decisions: shadowSample.decisions,
        wouldActivate: shadowSample.wouldActivate,
        currentActivated: shadowSample.currentActivated,
        agreementRate: shadowSample.decisions > 0 ? (shadowSample.decisions - shadowSample.wouldActivate) / shadowSample.decisions : null,
        sampled: actionCount("shadow_candidate") > shadowRows.length,
      },
      eval: evalReport
        ? {
            ranAt: evalReport.ranAt,
            total: evalReport.total,
            passed: evalReport.passed,
            failed: evalReport.failed,
            passRate: evalReport.passRate,
          }
        : { ranAt: null, total: null, passed: null, failed: null, passRate: null },
    };
  } catch {
    return emptyMetrics(generatedAt, windowDays, "The AI memory metrics could not be read.");
  }
}
