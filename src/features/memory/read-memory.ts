/**
 * [INPUT]: depends on Prisma `db` from @/lib/core/db and scope resolver from ./permissions
 * [OUTPUT]: exports active-scoped read plus member list/create/update/confirm/forget/proposal services
 * [POS]: centralized server-only memory services; draft facts stay invisible to chat until confirmation
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */
import { db } from "@/lib/core/db";
import type { MemoryAccessLevel, MemoryActorType, MemoryFact, MemoryProposalInput, MemoryScope, MemoryServiceView, MemoryWriteInput } from "./types";
import { canAccessScope, normalizeScope } from "./permissions";

export const MEMORY_TOKEN_CAP_DEFAULT = 800;
export const MEMORY_TTL_MS = 180 * 24 * 60 * 60 * 1000; // 180 days, unless the fact sets its own expiry

type MemoryStore = {
  aiMemory?: any;
  aiMemoryEvent?: any;
};

function store(): MemoryStore {
  return db as unknown as MemoryStore;
}

function memoryStore(): any {
  const rows = store().aiMemory;
  if (!rows) throw new Error("AI memory table is not available in this database");
  return rows;
}

function toIso(value: unknown): string | null {
  if (!value) return null;
  if (value instanceof Date) return value.toISOString();
  return String(value);
}

function toFact(row: any): MemoryFact {
  return {
    id: row.id,
    key: row.key,
    value: typeof row.value === "string" ? row.value : JSON.stringify(row.value ?? ""),
    category: row.category,
    sourceType: row.sourceType,
    confidence: row.confidence,
    status: row.status,
    lastUsedAt: toIso(row.lastUsedAt),
    useCount: row.useCount,
    expiresAt: toIso(row.expiresAt),
    updatedAt: row.updatedAt.toISOString(),
    createdAt: row.createdAt.toISOString(),
  };
}

function toView(row: any): MemoryServiceView {
  return {
    ...toFact(row),
    scopeType: row.scopeType,
    scopeId: row.scopeId,
    assistant: row.assistant,
    namespace: row.namespace,
    accessLevel: row.accessLevel,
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
    const fact = toFact(row);
    const cost = Math.ceil((fact.key.length + fact.value.length) / 4);
    if (selected.length > 0 && estimatedTokens + cost > tokenCap) break;
    selected.push(fact);
    estimatedTokens += cost;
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
  const expiresAt = input.expiresAt === undefined ? new Date(Date.now() + MEMORY_TTL_MS) : input.expiresAt;
  const row = await rows.upsert({
    where: {
      scopeType_scopeId_assistant_namespace_key: {
        scopeType: normalized.scopeType,
        scopeId: normalized.scopeId,
        assistant: normalized.assistant,
        namespace: normalized.namespace,
        key: input.key,
      },
    },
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
    },
    update: {
      category: input.category ?? "fact",
      value: JSON.stringify(input.value),
      sourceType: input.sourceType ?? "user_explicit",
      confidence: input.confidence ?? 0.8,
      status: "active",
      accessLevel: normalized.accessLevel,
      expiresAt,
    },
  });
  await audit({
    scope: normalized,
    key: input.key,
    action: "committed",
    actorType: input.actorId ? "USER" : "SYSTEM",
    actorId: input.actorId ?? null,
    reason: input.reason ?? null,
  });
  return toFact(row);
}

/** Store a chat-derived candidate as a draft. It cannot enter chat memory before confirmation. */
export async function proposeMemory(input: MemoryProposalInput): Promise<MemoryServiceView> {
  const normalized = normalizeScope(input.scope);
  const rows = memoryStore();
  const row = await rows.upsert({
    where: {
      scopeType_scopeId_assistant_namespace_key: {
        scopeType: normalized.scopeType,
        scopeId: normalized.scopeId,
        assistant: normalized.assistant,
        namespace: normalized.namespace,
        key: input.key,
      },
    },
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
      expiresAt: new Date(Date.now() + MEMORY_TTL_MS),
    },
    update: {
      category: input.category ?? "fact",
      value: JSON.stringify(input.value),
      sourceType: "assistant_inferred",
      confidence: input.confidence ?? 0.5,
      status: "draft",
      sourceChatId: input.chatSessionId ?? null,
      sourceMessageId: input.sourceMessageId ?? null,
      expiresAt: new Date(Date.now() + MEMORY_TTL_MS),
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
  const previousStatus = existing.status as MemoryFact["status"];
  const confirm = input.confirm === true;
  if (confirm && previousStatus !== "draft" && previousStatus !== "expired") throw new Error("Only a draft or stale fact can be confirmed");
  const renewedExpiry = confirm && previousStatus === "expired" ? new Date(Date.now() + MEMORY_TTL_MS) : input.expiresAt;
  const row = await rows.update({
    where: { id: input.id },
    data: {
      ...(input.key && input.key !== existing.key ? { key: input.key } : {}),
      ...(input.value !== undefined ? { value: JSON.stringify(input.value) } : {}),
      ...(input.category ? { category: input.category } : {}),
      ...(renewedExpiry !== undefined ? { expiresAt: renewedExpiry } : {}),
      ...(confirm ? { status: "active", sourceType: "user_explicit", confidence: Math.max(0.8, existing.confidence) } : {}),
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
  return toView(row);
}

/** Restore the status recorded by the last confirm/undo. No key change: the original fact stays unique. */
export async function undoMemory(input: { scope: MemoryScope; id: string; actorId: string; reason?: string }): Promise<MemoryServiceView> {
  const normalized = normalizeScope(input.scope);
  const rows = memoryStore();
  const events = store().aiMemoryEvent;
  const existing = await rows.findFirst({ where: { id: input.id, scopeType: normalized.scopeType, scopeId: normalized.scopeId, assistant: normalized.assistant, namespace: normalized.namespace } });
  if (!existing) throw new Error("Memory record not found");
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
  return toView(row);
}

/** Tombstone one fact and block re-learning from old chats by key. */
export async function forgetMemory(scope: MemoryScope, key: string, actorId?: string, reason?: string): Promise<void> {
  const normalized = normalizeScope(scope);
  if (!store().aiMemory) return;
  await memoryStore().updateMany({
    where: {
      scopeType: normalized.scopeType,
      scopeId: normalized.scopeId,
      assistant: normalized.assistant,
      namespace: normalized.namespace,
      key,
    },
    data: { status: "deleted" },
  });
  await audit({
    scope: normalized,
    key,
    action: "forgotten",
    actorType: actorId ? "USER" : "SYSTEM",
    actorId: actorId ?? null,
    reason: reason ?? null,
  });
}

/** Mark expired active facts once, keeping the rows for admin audit. */
export async function expireMemory(scope?: MemoryScope): Promise<number> {
  if (!store().aiMemory) return 0;
  const normalized = scope ? normalizeScope(scope) : null;
  const result = await memoryStore().updateMany({
    where: {
      ...(normalized
        ? { scopeType: normalized.scopeType, scopeId: normalized.scopeId, assistant: normalized.assistant, namespace: normalized.namespace }
        : {}),
      status: "active",
      expiresAt: { lte: new Date() },
    },
    data: { status: "expired" },
  });
  return result.count ?? 0;
}

/** At cap, drop the lowest-priority facts. */
export async function compressMemory(scope: MemoryScope, tokenCap = MEMORY_TOKEN_CAP_DEFAULT): Promise<number> {
  const facts = await readMemory(scope, Number.MAX_SAFE_INTEGER);
  if (facts.length <= 20) return 0;
  const retained = facts.slice(0, 20);
  const tokenTotal = retained.reduce((sum, f) => sum + Math.ceil((f.key.length + f.value.length) / 4), 0);
  if (tokenTotal <= tokenCap) return 0;
  for (const fact of facts.slice(20)) await forgetMemory(scope, fact.key);
  return facts.length - 20;
}
