/**
 * [INPUT]: depends on Prisma db, category TTL, revision/event helpers and strict candidate validation
 * [OUTPUT]: exports consolidateMemoryCandidates() and SHADOW_ACTIVATION_MIN_CONFIDENCE; applies ADD/UPDATE/MERGE/SUPERSEDE/NOOP under a per-scope advisory lock and logs shadow-only activation suggestions
 * [POS]: consolidation core of src/features/memory; superseded facts stay as archived rows with supersededBy and revisions, tombstones are never revived, and automatic activation stays off
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */
import type { Prisma } from "@prisma/client";
import { db } from "@/lib/core/db";
import type { ConsolidationOutcome, MemoryCandidate, MemoryRow, MemoryScope, NormalizedMemoryScope } from "./types";
import { normalizeScope } from "./permissions";
import { memoryExpiryFor } from "./read-memory";
import { MEMORY_CANDIDATE_LIMIT, validateMemoryCandidate } from "./candidate";
import { recordMemoryRevision } from "./revisions";
import { writeMemoryEvent } from "./events";

type ConsolidationMeta = {
  actorId: string | null;
  chatSessionId: string | null;
  sourceMessageId: string | null;
  now: Date;
};

function displayValue(raw: unknown): string {
  try {
    const parsed = JSON.parse(String(raw ?? ""));
    return typeof parsed === "string" ? parsed : JSON.stringify(parsed);
  } catch {
    return String(raw ?? "");
  }
}

function mergeValues(existingRaw: unknown, incoming: string): string {
  const existing = displayValue(existingRaw).trim();
  if (!existing) return incoming;
  if (existing.toLowerCase().includes(incoming.toLowerCase())) return existing;
  return `${existing}; ${incoming}`.slice(0, 2000);
}

function scopeWhere(scope: NormalizedMemoryScope, key: string) {
  return {
    scopeType_scopeId_assistant_namespace_key: {
      scopeType: scope.scopeType,
      scopeId: scope.scopeId,
      assistant: scope.assistant,
      namespace: scope.namespace,
      key,
    },
  };
}

async function writeEvent(
  client: Prisma.TransactionClient,
  scope: NormalizedMemoryScope,
  key: string,
  action: string,
  meta: ConsolidationMeta,
  extra: Record<string, unknown>,
): Promise<void> {
  await writeMemoryEvent(client, {
    scopeType: scope.scopeType,
    scopeId: scope.scopeId,
    namespace: scope.namespace,
    key,
    action,
    actorType: "SYSTEM",
    actorId: meta.actorId,
    chatSessionId: meta.chatSessionId,
    reason: typeof extra.reason === "string" ? extra.reason : null,
    meta: extra,
  });
}

async function supersedeWithDraft(
  client: Prisma.TransactionClient,
  scope: NormalizedMemoryScope,
  existing: MemoryRow,
  candidate: MemoryCandidate,
  meta: ConsolidationMeta,
): Promise<ConsolidationOutcome> {
  const archivedKey = `superseded:${existing.id}`;
  const previousKey = existing.key;
  await client.aiMemory.update({
    where: { id: existing.id },
    data: { key: archivedKey, status: "superseded", supersededAt: meta.now, supersededBy: null },
  });
  const created = await client.aiMemory.create({
    data: {
      scopeType: scope.scopeType,
      scopeId: scope.scopeId,
      assistant: scope.assistant,
      namespace: scope.namespace,
      key: candidate.key,
      category: candidate.category,
      value: JSON.stringify(candidate.value),
      sourceType: "assistant_inferred",
      confidence: candidate.confidence,
      status: "draft",
      accessLevel: scope.accessLevel,
      sourceChatId: meta.chatSessionId,
      sourceMessageId: meta.sourceMessageId,
      expiresAt: memoryExpiryFor(candidate.category, meta.now),
    },
  });
  const superseded = await client.aiMemory.update({
    where: { id: existing.id },
    data: { supersededBy: created.id },
  });
  await recordMemoryRevision({
    client,
    memoryId: existing.id,
    action: "superseded",
    row: superseded,
    reason: candidate.reason,
    actorType: "SYSTEM",
    actorId: meta.actorId,
  });
  const newRevision = await recordMemoryRevision({
    client,
    memoryId: created.id,
    action: "proposed",
    row: created,
    reason: candidate.reason,
    actorType: "SYSTEM",
    actorId: meta.actorId,
  });
  await writeEvent(client, scope, candidate.key, "superseded", meta, {
    supersededBy: created.id,
    previousKey,
    archivedKey,
    consolidationAction: "SUPERSEDE",
  });
  await writeEvent(client, scope, candidate.key, "proposed", meta, {
    consolidationAction: "SUPERSEDE",
    supersededId: existing.id,
    sourceMessageId: meta.sourceMessageId,
  });
  return {
    action: "SUPERSEDE",
    key: candidate.key,
    memoryId: created.id,
    supersededId: existing.id,
    revision: newRevision,
    reason: candidate.reason,
  };
}

function rawCandidateKey(raw: unknown): string {
  if (!raw || typeof raw !== "object" || !("key" in raw)) return "";
  const key = (raw as { key?: unknown }).key;
  return typeof key === "string" ? key : "";
}

/** Shadow policy suggestion only; automatic activation remains disabled. */
export const SHADOW_ACTIVATION_MIN_CONFIDENCE = 0.8;

type ShadowFields = { key: string; proposedAction: string; category: string; confidence: number };

function rawShadowFields(raw: unknown): ShadowFields {
  const record = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  return {
    key: rawCandidateKey(raw),
    proposedAction: typeof record.proposedAction === "string" ? record.proposedAction : "UNKNOWN",
    category: typeof record.category === "string" ? record.category : "unknown",
    confidence: typeof record.confidence === "number" && Number.isFinite(record.confidence) ? record.confidence : 0,
  };
}

function shadowWouldActivate(outcomeAction: ConsolidationOutcome["action"], fields: ShadowFields): boolean {
  return outcomeAction !== "REJECTED" && outcomeAction !== "NOOP" && fields.category !== "temporary" && fields.confidence >= SHADOW_ACTIVATION_MIN_CONFIDENCE;
}

async function writeShadowDecision(
  client: Prisma.TransactionClient,
  scope: NormalizedMemoryScope,
  rawCandidate: unknown,
  outcome: ConsolidationOutcome,
  meta: ConsolidationMeta,
): Promise<void> {
  if (outcome.action === "NOOP") return;
  const fields = rawShadowFields(rawCandidate);
  await writeMemoryEvent(client, {
    scopeType: scope.scopeType,
    scopeId: scope.scopeId,
    namespace: scope.namespace,
    key: outcome.key || fields.key || null,
    action: "shadow_candidate",
    actorType: "SYSTEM",
    actorId: meta.actorId,
    chatSessionId: meta.chatSessionId,
    reason: null,
    meta: {
      outcomeAction: outcome.action,
      proposedAction: fields.proposedAction,
      category: fields.category,
      confidence: Math.round(fields.confidence * 1000) / 1000,
      currentStatus: "draft",
      wouldActivate: shadowWouldActivate(outcome.action, fields),
    },
  });
}

async function consolidateOne(
  client: Prisma.TransactionClient,
  scope: NormalizedMemoryScope,
  rawCandidate: unknown,
  meta: ConsolidationMeta,
): Promise<ConsolidationOutcome> {
  const checked = validateMemoryCandidate(rawCandidate, []);
  if (!checked.ok) return { action: "REJECTED", key: rawCandidateKey(rawCandidate), reason: checked.reason };
  const candidate = checked.candidate;
  const existing: MemoryRow | null = await client.aiMemory.findUnique({ where: scopeWhere(scope, candidate.key) });
  if (existing?.status === "deleted") {
    await writeEvent(client, scope, candidate.key, "consolidation_blocked", meta, { reason: "tombstone", proposedAction: candidate.proposedAction });
    return { action: "REJECTED", key: candidate.key, reason: "Tombstoned memory keys cannot be re-learned." };
  }
  if (candidate.proposedAction === "NOOP") return { action: "NOOP", key: candidate.key, reason: candidate.reason };

  const nextRaw = JSON.stringify(candidate.value);
  if (existing?.sourceType === "assistant_inferred" && existing.sourceMessageId === meta.sourceMessageId && existing.value === nextRaw) {
    return { action: "NOOP", key: candidate.key, memoryId: existing.id, reason: "Already processed from this source message." };
  }
  const liveActive = existing?.status === "active" && (!existing.expiresAt || existing.expiresAt > meta.now);
  if (liveActive) {
    if (existing.value === nextRaw && existing.category === candidate.category) {
      return { action: "NOOP", key: candidate.key, memoryId: existing.id, reason: "Identical active fact already exists." };
    }
    const value = candidate.proposedAction === "MERGE" ? mergeValues(existing.value, candidate.value) : candidate.value;
    return supersedeWithDraft(client, scope, existing, { ...candidate, value }, meta);
  }

  if (existing && (existing.status === "draft" || existing.status === "expired" || existing.status === "superseded")) {
    const value = candidate.proposedAction === "MERGE" ? mergeValues(existing.value, candidate.value) : candidate.value;
    const serialized = JSON.stringify(value);
    if (existing.status === "draft" && existing.value === serialized && existing.category === candidate.category) {
      return { action: "NOOP", key: candidate.key, memoryId: existing.id, reason: "Draft already contains this candidate." };
    }
    const updated = await client.aiMemory.update({
      where: { id: existing.id },
      data: {
        category: candidate.category,
        value: serialized,
        sourceType: "assistant_inferred",
        confidence: candidate.confidence,
        status: "draft",
        deletedAt: null,
        sourceChatId: existing.sourceChatId ?? meta.chatSessionId,
        sourceMessageId: meta.sourceMessageId ?? existing.sourceMessageId,
        expiresAt: memoryExpiryFor(candidate.category, meta.now),
      },
    });
    const action = candidate.proposedAction === "MERGE" ? "MERGE" : "UPDATE";
    const revision = await recordMemoryRevision({
      client,
      memoryId: updated.id,
      action: existing.status === "draft" ? "edited" : "proposed",
      row: updated,
      reason: candidate.reason,
      actorType: "SYSTEM",
      actorId: meta.actorId,
    });
    await writeEvent(client, scope, candidate.key, existing.status === "draft" ? "edited" : "proposed", meta, {
      consolidationAction: action,
      sourceMessageId: meta.sourceMessageId,
    });
    return { action, key: candidate.key, memoryId: updated.id, revision, reason: candidate.reason };
  }

  const created = await client.aiMemory.create({
    data: {
      scopeType: scope.scopeType,
      scopeId: scope.scopeId,
      assistant: scope.assistant,
      namespace: scope.namespace,
      key: candidate.key,
      category: candidate.category,
      value: nextRaw,
      sourceType: "assistant_inferred",
      confidence: candidate.confidence,
      status: "draft",
      accessLevel: scope.accessLevel,
      sourceChatId: meta.chatSessionId,
      sourceMessageId: meta.sourceMessageId,
      expiresAt: memoryExpiryFor(candidate.category, meta.now),
    },
  });
  const revision = await recordMemoryRevision({
    client,
    memoryId: created.id,
    action: "proposed",
    row: created,
    reason: candidate.reason,
    actorType: "SYSTEM",
    actorId: meta.actorId,
  });
  await writeEvent(client, scope, candidate.key, "proposed", meta, {
    consolidationAction: "ADD",
    sourceMessageId: meta.sourceMessageId,
  });
  return { action: "ADD", key: candidate.key, memoryId: created.id, revision, reason: candidate.reason };
}

/**
 * Consolidate candidates for one isolated scope inside one transaction with a per-scope advisory lock.
 * Only draft rows are created or edited; active conflicts write a superseded lineage instead of deleting history.
 */
export async function consolidateMemoryCandidates(input: {
  scope: MemoryScope;
  candidates: MemoryCandidate[];
  actorId?: string | null;
  chatSessionId?: string | null;
  sourceMessageId?: string | null;
  now?: Date;
}): Promise<ConsolidationOutcome[]> {
  const scope = normalizeScope(input.scope);
  const store = db as unknown as { aiMemory?: unknown; aiMemoryRevision?: unknown };
  if (!store.aiMemory || !input.candidates?.length) return [];
  const now = input.now instanceof Date && !Number.isNaN(input.now.getTime()) ? input.now : new Date();
  const meta: ConsolidationMeta = {
    actorId: input.actorId ?? null,
    chatSessionId: input.chatSessionId ?? null,
    sourceMessageId: input.sourceMessageId ?? null,
    now,
  };
  const lockKey = `memory-consolidate:${scope.scopeType}:${scope.scopeId}:${scope.assistant}:${scope.namespace}`;
  const candidates = input.candidates.slice(0, MEMORY_CANDIDATE_LIMIT);
  return db.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${lockKey}))`;
    const outcomes: ConsolidationOutcome[] = [];
    for (const candidate of candidates) {
      const outcome = await consolidateOne(tx, scope, candidate, meta);
      outcomes.push(outcome);
      await writeShadowDecision(tx, scope, candidate, outcome, meta);
    }
    return outcomes;
  });
}
