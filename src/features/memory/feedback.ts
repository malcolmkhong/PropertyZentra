/**
 * [INPUT]: depends on Prisma `db`, scope permissions from ./permissions, retrieval contracts from ./retrieval, and audit writer from ./events
 * [OUTPUT]: exports recordMemoryRetrieval(), recordMemoryFeedback(), listMemorySources() and feedback source contracts
 * [POS]: retrieval audit and member feedback layer of src/features/memory; metadata stores IDs and scores only, never fact values or queries
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */
import { db } from "@/lib/core/db";
import type { MemoryCategory, MemoryFact, MemoryScope } from "./types";
import type { MemberMemoryCaller } from "./permissions";
import { canAccessScope, memberMemoryScopes, normalizeScope } from "./permissions";
import type { MemoryRetrievalLayer, RetrievedMemory } from "./retrieval";
import { memoryDisplayValue, toMemoryFact } from "./read-memory";
import { writeMemoryEvent } from "./events";

export type MemoryFeedbackVerdict = "relevant" | "not_relevant" | "correction";

export type MemorySourceLine = {
  id: string;
  key: string;
  value: string;
  category: MemoryCategory;
  namespace: string;
  layer: MemoryRetrievalLayer;
  score: number;
  why: string;
};

export type MemorySourceEvent = {
  id: string;
  createdAt: string;
  chatSessionId: string | null;
  sources: MemorySourceLine[];
};

export type MemoryFeedbackResult =
  | { ok: true }
  | { ok: false; status: 403 | 404; error: string };

function scopeKey(scope: MemoryScope): string {
  return `${scope.scopeType}:${scope.scopeId}:${scope.namespace}`;
}

/** Log one retrieval event per touched scope; meta contains only memory ids, layer names and scores. */
export async function recordMemoryRetrieval(input: {
  items: readonly RetrievedMemory[];
  actorId: string;
  chatSessionId?: string | null;
  totalTokens?: number;
  now?: Date;
}): Promise<void> {
  if (input.items.length === 0) return;
  const groups = new Map<string, { scope: MemoryScope; rows: { id: string; layer: MemoryRetrievalLayer; score: number }[] }>();
  for (const item of input.items) {
    const key = scopeKey(item.scope);
    const group = groups.get(key) ?? { scope: item.scope, rows: [] };
    group.rows.push({ id: item.fact.id, layer: item.layer, score: Math.round(item.score * 1000) / 1000 });
    groups.set(key, group);
  }
  for (const group of groups.values()) {
    await writeMemoryEvent(db, {
      scopeType: group.scope.scopeType,
      scopeId: group.scope.scopeId,
      namespace: group.scope.namespace,
      key: null,
      action: "retrieved",
      actorType: "SYSTEM",
      actorId: input.actorId,
      chatSessionId: input.chatSessionId ?? null,
      meta: {
        items: group.rows,
        ...(typeof input.totalTokens === "number" && Number.isFinite(input.totalTokens)
          ? { totalTokens: Math.max(0, Math.round(input.totalTokens)) }
          : {}),
      },
    });
  }
}

/** Record one member feedback signal against a fact the caller can currently access. */
export async function recordMemoryFeedback(input: {
  caller: MemberMemoryCaller;
  memoryId: string;
  verdict: MemoryFeedbackVerdict;
}): Promise<MemoryFeedbackResult> {
  const scopes = memberMemoryScopes(input.caller)
    .map(normalizeScope)
    .filter((scope) => canAccessScope(input.caller, scope));
  if (scopes.length === 0) return { ok: false, status: 403, error: "Memory is not available to this account." };
  const rows = db.aiMemory;
  if (!rows) return { ok: false, status: 404, error: "Memory record not found." };
  let found: { scopeId: string | null; scopeType: string; namespace: string; key: string } | null = null;
  for (const scope of scopes) {
    const row = await rows.findFirst({
      where: { id: input.memoryId, scopeType: scope.scopeType, scopeId: scope.scopeId, assistant: scope.assistant, namespace: scope.namespace, status: { not: "deleted" } },
      select: { scopeId: true, scopeType: true, namespace: true, key: true },
    });
    if (row) {
      found = row;
      break;
    }
  }
  if (!found) return { ok: false, status: 404, error: "Memory record not found." };
  await writeMemoryEvent(db, {
    scopeType: found.scopeType,
    scopeId: found.scopeId,
    namespace: found.namespace,
    key: found.key,
    action: `feedback_${input.verdict}`,
    actorType: "USER",
    actorId: input.caller.id,
    meta: { memoryId: input.memoryId, verdict: input.verdict },
  });
  return { ok: true };
}

type ParsedRetrievalItem = { id: string; layer: MemoryRetrievalLayer; score: number };

function parseRetrievalMeta(raw: string | null): ParsedRetrievalItem[] {
  if (!raw) return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object") return [];
    const items = (parsed as { items?: unknown }).items;
    if (!Array.isArray(items)) return [];
    const result: ParsedRetrievalItem[] = [];
    for (const item of items) {
      if (!item || typeof item !== "object") continue;
      const record = item as { id?: unknown; layer?: unknown; score?: unknown };
      if (typeof record.id !== "string") continue;
      if (record.layer !== "core" && record.layer !== "relevant") continue;
      result.push({ id: record.id, layer: record.layer, score: typeof record.score === "number" ? record.score : 0 });
    }
    return result;
  } catch {
    return [];
  }
}

function whyFor(layer: MemoryRetrievalLayer): string {
  return layer === "core" ? "Used often in your recent chats." : "Matched words in this message.";
}

/** Latest retrieval events for scopes the member can access, resolved to current fact text. */
export async function listMemorySources(caller: MemberMemoryCaller, limit = 5): Promise<MemorySourceEvent[]> {
  const scopes = memberMemoryScopes(caller)
    .map(normalizeScope)
    .filter((scope) => canAccessScope(caller, scope));
  if (scopes.length === 0 || !db.aiMemoryEvent || !db.aiMemory) return [];
  const events = await db.aiMemoryEvent.findMany({
    where: {
      action: "retrieved",
      OR: scopes.map((scope) => ({ scopeType: scope.scopeType, scopeId: scope.scopeId, namespace: scope.namespace })),
    },
    orderBy: { createdAt: "desc" },
    take: Math.max(1, Math.min(20, limit)),
  });
  const parsed = events.map((event) => ({ event, items: parseRetrievalMeta(event.meta) })).filter((entry) => entry.items.length > 0);
  const ids = [...new Set(parsed.flatMap((entry) => entry.items.map((item) => item.id)))];
  if (ids.length === 0) return [];
  const facts = new Map<string, MemoryFact & { namespace: string }>();
  for (const scope of scopes) {
    const rows = await db.aiMemory.findMany({
      where: { id: { in: ids }, scopeType: scope.scopeType, scopeId: scope.scopeId, assistant: scope.assistant, namespace: scope.namespace, status: { not: "deleted" } },
    });
    for (const row of rows) facts.set(row.id, { ...toMemoryFact(row), namespace: scope.namespace });
  }
  return parsed
    .map(({ event, items }) => ({
      id: event.id,
      createdAt: event.createdAt.toISOString(),
      chatSessionId: event.chatSessionId,
      sources: items.flatMap((item): MemorySourceLine[] => {
        const fact = facts.get(item.id);
        if (!fact) return [];
        return [{
          id: fact.id,
          key: fact.key,
          value: memoryDisplayValue(fact.value),
          category: fact.category,
          namespace: fact.namespace,
          layer: item.layer,
          score: item.score,
          why: whyFor(item.layer),
        }];
      }),
    }))
    .filter((event) => event.sources.length > 0);
}
