/**
 * [INPUT]: depends on Prisma `db` from @/lib/core/db, scope resolver from ./permissions, and revision writer from ./revisions
 * [OUTPUT]: exports active-scoped read plus member list/create/update/confirm/forget/proposal services, category TTL helpers, row mappers, memoryDisplayValue() and revision snapshots
 * [POS]: centralized server-only memory services; draft facts stay invisible to chat until confirmation
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */
import type { PrismaClient } from "@prisma/client";
import { db } from "@/lib/core/db";
import type { MemoryAccessLevel, MemoryActorType, MemoryAssistant, MemoryCategory, MemoryFact, MemoryProposalInput, MemoryRow, MemoryScope, MemoryScopeType, MemoryServiceView, MemorySourceType, MemoryStatus, MemoryWriteInput } from "./types";
import { canAccessScope, normalizeScope } from "./permissions";
import { recordMemoryRevision } from "./revisions";

const DAY_MS = 24 * 60 * 60 * 1000;
export const MEMORY_TOKEN_CAP_DEFAULT = 800;
export const MEMORY_TTL_MS = 180 * DAY_MS; // legacy default; new writes use memoryExpiryFor(category)
export const MEMORY_TTL_DAYS: Record<MemoryCategory, number> = {
  temporary: 7,
  preference: 180,
  habit: 180,
  style: 180,
  fact: 365,
};

/** Category-specific expiry: temporary facts expire quickly; explicit facts live longer. */
export function memoryExpiryFor(category: string, now = new Date()): Date {
  const days = MEMORY_TTL_DAYS[category as MemoryCategory] ?? 180;
  return new Date(now.getTime() + days * DAY_MS);
}

/** Thrown when an automatic proposal tries to revive a forgotten tombstone. */
export class MemoryTombstoneError extends Error {
  constructor() {
    super("This memory was deleted and cannot be re-learned.");
    this.name = "MemoryTombstoneError";
  }
}

/** Thrown when a draft proposal targets a key that already has a live active fact. */
export class MemoryConflictError extends Error {
  constructor() {
    super("An active memory already exists for this key.");
    this.name = "MemoryConflictError";
  }
}

type MemoryStore = Partial<Pick<PrismaClient, "aiMemory" | "aiMemoryEvent">>;

function store(): MemoryStore {
  return db as unknown as MemoryStore;
}

function memoryStore(): NonNullable<MemoryStore["aiMemory"]> {
  const rows = store().aiMemory;
  if (!rows) throw new Error("AI memory table is not available in this database");
  return rows;
}

function toIso(value: unknown): string | null {
  if (!value) return null;
  if (value instanceof Date) return value.toISOString();
  return String(value);
}

export function toMemoryFact(row: MemoryRow): MemoryFact {
  return {
    id: row.id,
    key: row.key,
    value: typeof row.value === "string" ? row.value : JSON.stringify(row.value ?? ""),
    category: row.category as MemoryCategory,
    sourceType: row.sourceType as MemorySourceType,
    confidence: row.confidence,
    status: row.status as MemoryStatus,
    lastUsedAt: toIso(row.lastUsedAt),
    useCount: row.useCount,
    expiresAt: toIso(row.expiresAt),
    supersededAt: toIso(row.supersededAt),
    supersededBy: row.supersededBy ?? null,
    updatedAt: row.updatedAt.toISOString(),
    createdAt: row.createdAt.toISOString(),
  };
}

function toView(row: MemoryRow): MemoryServiceView {
  return {
    ...toMemoryFact(row),
    scopeType: row.scopeType as MemoryScopeType,
    scopeId: row.scopeId,
    assistant: row.assistant as MemoryAssistant,
    namespace: row.namespace,
    accessLevel: row.accessLevel as MemoryAccessLevel,
    sourceChatId: row.sourceChatId ?? null,
    sourceMessageId: row.sourceMessageId ?? null,
  };
}

/** Active predicate shared by chat reads and member lists: drafts and expired facts never load. */
export function activeWhere(now = new Date()) {
  return {
    status: "active",
    OR: [{ expiresAt: null }, { expiresAt: { gt: now } }],
  };
}

async function audit(input: {
  scope: { scopeType: string; scopeId: string; namespace: string };
  key?: string | null;
  action: string;
  actorType: MemoryActorType;
  actorId?: string | null;
  chatSessionId?: string | null;
  reason?: string | null;
  meta?: Record<string, unknown>;
}): Promise<void> {
  const rows = store().aiMemoryEvent;
  if (!rows) return;
  await rows.create({
    data: {
      scopeType: input.scope.scopeType,
      scopeId: input.scope.scopeId,
      namespace: input.scope.namespace,
      key: input.key ?? null,
      action: input.action,
      actorType: input.actorType,
      actorId: input.actorId ?? null,
      chatSessionId: input.chatSessionId ?? null,
      reason: input.reason ?? null,
      meta: input.meta ? JSON.stringify(input.meta) : null,
    },
  });
}

export function memoryDisplayValue(value: string): string {
  try {
    const parsed = JSON.parse(value);
    return typeof parsed === "string" ? parsed : JSON.stringify(parsed);
  } catch {
    return value;
  }
}

/** Shrink one fact so key + JSON value fit the remaining character budget. */
function clipFactToChars(fact: MemoryFact, maxTotalChars: number): MemoryFact | null {
  const maxValueChars = maxTotalChars - fact.key.length;
  if (maxValueChars < 16) return null;
  const text = memoryDisplayValue(fact.value);
  let limit = Math.min(text.length, Math.max(0, maxValueChars - 1));
  while (limit > 0) {
    const clipped = `${text.slice(0, limit).trimEnd()}…`;
    const value = JSON.stringify(clipped);
    if (value.length <= maxValueChars) return { ...fact, value };
    limit = Math.max(0, Math.min(limit - 1, Math.floor((limit * maxValueChars) / Math.max(1, value.length)) - 1));
  }
  return null;
}

/** Read active facts for one isolated scope, bounded by token estimate. */
export async function readMemory(scope: MemoryScope, tokenCap = MEMORY_TOKEN_CAP_DEFAULT): Promise<MemoryFact[]> {
  const normalized = normalizeScope(scope);
  if (!store().aiMemory) return []; // Schema not applied yet; chat stays stable.
  const rows = await memoryStore().findMany({
    where: {
      scopeType: normalized.scopeType,
      scopeId: normalized.scopeId,
      assistant: normalized.assistant,
      namespace: normalized.namespace,
      ...activeWhere(),
    },
    orderBy: [{ confidence: "desc" }, { lastUsedAt: "desc" }, { updatedAt: "desc" }],
    take: 20,
  });
  const selected: MemoryFact[] = [];
  let estimatedTokens = 0;
  for (const row of rows) {
    const fact = toMemoryFact(row);
    const remaining = tokenCap - estimatedTokens;
    if (remaining <= 0) break;
    const cost = Math.ceil((fact.key.length + fact.value.length) / 4);
    if (cost <= remaining) {
      selected.push(fact);
      estimatedTokens += cost;
      continue;
    }
    // An oversized fact is clipped (or skipped) instead of being kept past the cap.
    const clipped = clipFactToChars(fact, remaining * 4);
    if (!clipped) continue;
    const clippedCost = Math.ceil((clipped.key.length + clipped.value.length) / 4);
    if (clippedCost <= remaining) {
      selected.push(clipped);
      estimatedTokens += clippedCost;
    }
  }
  return selected;
}

/** List every non-deleted fact in a caller-approved scope, including drafts and stale facts. */
export async function listMemory(scope: MemoryScope, caller: { id: string; role: string; agencyId?: string | null; agency?: string | null }): Promise<MemoryServiceView[]> {
  const normalized = normalizeScope(scope);
  const callerAgency = caller.agencyId ?? caller.agency ?? null;
  if (!canAccessScope(caller, normalized)) return [];
  if (!store().aiMemory) return [];
  const rows = await memoryStore().findMany({
    where: {
      scopeType: normalized.scopeType,
      scopeId: normalized.scopeId,
      assistant: normalized.assistant,
      namespace: normalized.namespace,
      status: { not: "deleted" },
    },
    orderBy: [{ status: "asc" }, { updatedAt: "desc" }],
    take: 200,
  });
  return rows.map(toView);
}

/** Write one explicit fact. Server-side only; the model never calls this as a tool. */
export async function commitMemory(input: MemoryWriteInput): Promise<MemoryFact> {
  const normalized = normalizeScope(input.scope);
  const rows = memoryStore();
  const expiresAt = input.expiresAt === undefined ? memoryExpiryFor(input.category ?? "fact") : input.expiresAt;
  const uniqueKey = {
    scopeType: normalized.scopeType,
    scopeId: normalized.scopeId,
    assistant: normalized.assistant,
    namespace: normalized.namespace,
    key: input.key,
  };
  const existing = await rows.findUnique({ where: { scopeType_scopeId_assistant_namespace_key: uniqueKey }, select: { status: true } });
  const replacedTombstone = existing?.status === "deleted";
  const row = await rows.upsert({
    where: { scopeType_scopeId_assistant_namespace_key: uniqueKey },
    create: {
      scopeType: normalized.scopeType,
      scopeId: normalized.scopeId,
      assistant: normalized.assistant,
      namespace: normalized.namespace,
      key: input.key,
      category: input.category ?? "fact",
      value: JSON.stringify(input.value),
      sourceType: input.sourceType ?? "user_explicit",
      confidence: input.confidence ?? 0.8,
      status: "active",
      accessLevel: normalized.accessLevel,
      expiresAt,
      deletedAt: null,
    },
    update: {
      category: input.category ?? "fact",
      value: JSON.stringify(input.value),
      sourceType: input.sourceType ?? "user_explicit",
      confidence: input.confidence ?? 0.8,
      status: "active",
      accessLevel: normalized.accessLevel,
      expiresAt,
      deletedAt: null,
    },
  });
  await audit({
    scope: normalized,
    key: input.key,
    action: "committed",
    actorType: input.actorId ? "USER" : "SYSTEM",
    actorId: input.actorId ?? null,
    reason: input.reason ?? null,
    ...(replacedTombstone ? { meta: { replacedTombstone: true } } : {}),
  });
  await recordMemoryRevision({
    memoryId: row.id,
    action: existing?.status === "deleted" ? "restored" : existing ? "updated" : "created",
    row,
    reason: input.reason ?? null,
    actorType: input.actorId ? "USER" : "SYSTEM",
    actorId: input.actorId ?? null,
  });
  return toMemoryFact(row);
}

/** Store a chat-derived candidate as a draft. It cannot enter chat memory before confirmation. */
export async function proposeMemory(input: MemoryProposalInput): Promise<MemoryServiceView> {
  const normalized = normalizeScope(input.scope);
  const rows = memoryStore();
  const uniqueKey = {
    scopeType: normalized.scopeType,
    scopeId: normalized.scopeId,
    assistant: normalized.assistant,
    namespace: normalized.namespace,
    key: input.key,
  };
  const existing = await rows.findUnique({
    where: { scopeType_scopeId_assistant_namespace_key: uniqueKey },
    select: { id: true, status: true, expiresAt: true },
  });
  if (existing?.status === "deleted") throw new MemoryTombstoneError();
  if (existing?.status === "active" && (!existing.expiresAt || existing.expiresAt > new Date())) {
    await audit({
      scope: normalized,
      key: input.key,
      action: "proposed_conflict",
      actorType: "SYSTEM",
      actorId: input.actorId ?? null,
      chatSessionId: input.chatSessionId ?? null,
      meta: { existingId: existing.id, existingStatus: existing.status, proposedLength: String(input.value ?? "").length },
    });
    throw new MemoryConflictError();
  }
  const expiresAt = memoryExpiryFor(input.category ?? "fact");
  const row = await rows.upsert({
    where: { scopeType_scopeId_assistant_namespace_key: uniqueKey },
    create: {
      scopeType: normalized.scopeType,
      scopeId: normalized.scopeId,
      assistant: normalized.assistant,
      namespace: normalized.namespace,
      key: input.key,
      category: input.category ?? "fact",
      value: JSON.stringify(input.value),
      sourceType: "assistant_inferred",
      confidence: input.confidence ?? 0.5,
      status: "draft",
      accessLevel: normalized.accessLevel,
      sourceChatId: input.chatSessionId ?? null,
      sourceMessageId: input.sourceMessageId ?? null,
      expiresAt,
    },
    update: {
      category: input.category ?? "fact",
      value: JSON.stringify(input.value),
      sourceType: "assistant_inferred",
      confidence: input.confidence ?? 0.5,
      status: "draft",
      sourceChatId: input.chatSessionId ?? null,
      sourceMessageId: input.sourceMessageId ?? null,
      expiresAt,
      deletedAt: null,
    },
  });
  await audit({
    scope: normalized,
    key: input.key,
    action: "proposed",
    actorType: "SYSTEM",
    chatSessionId: input.chatSessionId ?? null,
    meta: { sourceMessageId: input.sourceMessageId ?? null },
  });
  await recordMemoryRevision({
    memoryId: row.id,
    action: existing ? "draft_updated" : "proposed",
    row,
    reason: "Chat-derived memory proposal",
    actorType: "SYSTEM",
    actorId: input.actorId ?? null,
  });
  return toView(row);
}

/**
 * Confirm a draft or edit an active fact. `previousStatus` records the pre-write state in the audit
 * row so undo can restore `draft` without guessing the fact's earlier visibility.
 */
export async function updateMemory(input: {
  scope: MemoryScope;
  id: string;
  key?: string;
  value?: unknown;
  category?: MemoryFact["category"];
  expiresAt?: Date | string | null;
  confirm?: boolean;
  actorId: string;
  reason?: string;
}): Promise<MemoryServiceView> {
  const normalized = normalizeScope(input.scope);
  const rows = memoryStore();
  const existing = await rows.findFirst({ where: { id: input.id, scopeType: normalized.scopeType, scopeId: normalized.scopeId, assistant: normalized.assistant, namespace: normalized.namespace } });
  if (!existing) throw new Error("Memory record not found");
  if (existing.status === "deleted") throw new Error("Deleted memory tombstones cannot be edited or confirmed");
  const previousStatus = existing.status as MemoryFact["status"];
  const confirm = input.confirm === true;
  if (confirm && previousStatus !== "draft" && previousStatus !== "expired") throw new Error("Only a draft or stale fact can be confirmed");
  const renewedExpiry = confirm && previousStatus === "expired" ? memoryExpiryFor(input.category ?? existing.category) : input.expiresAt;
  const row = await rows.update({
    where: { id: input.id },
    data: {
      ...(input.key && input.key !== existing.key ? { key: input.key } : {}),
      ...(input.value !== undefined ? { value: JSON.stringify(input.value) } : {}),
      ...(input.category ? { category: input.category } : {}),
      ...(renewedExpiry !== undefined ? { expiresAt: renewedExpiry } : {}),
      ...(confirm ? { status: "active", deletedAt: null, sourceType: "user_explicit", confidence: Math.max(0.8, existing.confidence) } : {}),
    },
  });
  await audit({
    scope: normalized,
    key: row.key,
    action: confirm ? "confirmed" : "edited",
    actorType: "USER",
    actorId: input.actorId,
    reason: input.reason ?? null,
    meta: { previousStatus, previousValueLength: String(existing.value ?? "").length },
  });
  await recordMemoryRevision({
    memoryId: row.id,
    action: confirm ? "confirmed" : "edited",
    row,
    reason: input.reason ?? null,
    actorType: "USER",
    actorId: input.actorId,
  });
  return toView(row);
}

/** Restore the status recorded by the last confirm/undo. No key change: the original fact stays unique. */
export async function undoMemory(input: { scope: MemoryScope; id: string; actorId: string; reason?: string }): Promise<MemoryServiceView> {
  const normalized = normalizeScope(input.scope);
  const rows = memoryStore();
  const events = store().aiMemoryEvent;
  const existing = await rows.findFirst({ where: { id: input.id, scopeType: normalized.scopeType, scopeId: normalized.scopeId, assistant: normalized.assistant, namespace: normalized.namespace } });
  if (!existing) throw new Error("Memory record not found");
  if (existing.status === "deleted") throw new Error("Deleted memory tombstones cannot be undone");
  const lastEvent = events
    ? await events.findFirst({
        where: { scopeType: normalized.scopeType, scopeId: normalized.scopeId, namespace: normalized.namespace, key: existing.key, action: { in: ["confirmed", "undone"] }, actorId: input.actorId },
        orderBy: { createdAt: "desc" },
      })
    : null;
  let previousStatus: MemoryFact["status"] = "draft";
  try {
    const meta = lastEvent?.meta ? JSON.parse(lastEvent.meta) : null;
    if (meta?.previousStatus === "draft" || meta?.previousStatus === "active") previousStatus = meta.previousStatus;
  } catch {
    // Malformed audit metadata falls back to draft: undo must never reactivate an unseen proposal.
  }
  const row = await rows.update({ where: { id: input.id }, data: { status: previousStatus } });
  await audit({
    scope: normalized,
    key: row.key,
    action: "undone",
    actorType: "USER",
    actorId: input.actorId,
    reason: input.reason ?? null,
    meta: { previousStatus },
  });
  await recordMemoryRevision({
    memoryId: row.id,
    action: "restored",
    row,
    reason: input.reason ?? null,
    actorType: "USER",
    actorId: input.actorId,
  });
  return toView(row);
}

/** Tombstone one fact and block re-learning from old chats by key. */
export async function forgetMemory(scope: MemoryScope, key: string, actorId?: string, reason?: string): Promise<void> {
  const normalized = normalizeScope(scope);
  if (!store().aiMemory) return;
  const rows = memoryStore();
  const where = {
    scopeType: normalized.scopeType,
    scopeId: normalized.scopeId,
    assistant: normalized.assistant,
    namespace: normalized.namespace,
    key,
  };
  const existing = await rows.findFirst({ where, select: { id: true } });
  await rows.updateMany({ where, data: { status: "deleted", deletedAt: new Date() } });
  if (existing) {
    const row = await rows.findUnique({ where: { id: existing.id } });
    if (row) {
      await recordMemoryRevision({
        memoryId: row.id,
        action: "deleted",
        row,
        reason: reason ?? null,
        actorType: actorId ? "USER" : "SYSTEM",
        actorId: actorId ?? null,
      });
    }
  }
  await audit({
    scope: normalized,
    key,
    action: "forgotten",
    actorType: actorId ? "USER" : "SYSTEM",
    actorId: actorId ?? null,
    reason: reason ?? null,
  });
}
