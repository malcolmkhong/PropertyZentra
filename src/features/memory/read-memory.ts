/**
 * [INPUT]: depends on Prisma `db` from @/lib/core/db and scope resolver from ./permissions
 * [OUTPUT]: exports readMemory(), commitMemory(), forgetMemory(), compressMemory()
 * [POS]: centralized server-only memory services; model tools never call these writes directly
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */
import { db } from "@/lib/core/db";
import type { MemoryFact, MemoryScope, MemoryWriteInput } from "./types";
import { normalizeScope } from "./permissions";

export const MEMORY_TOKEN_CAP_DEFAULT = 800;

function toFact(row: any): MemoryFact {
  return {
    id: row.id,
    key: row.key,
    value: row.value,
    category: row.category,
    sourceType: row.sourceType,
    confidence: row.confidence,
    status: row.status,
    lastUsedAt: row.lastUsedAt?.toISOString() ?? null,
    useCount: row.useCount,
    updatedAt: row.updatedAt.toISOString(),
  };
}

/** Read active facts for one isolated scope, bounded by token estimate. */
export async function readMemory(scope: MemoryScope, tokenCap = MEMORY_TOKEN_CAP_DEFAULT): Promise<MemoryFact[]> {
  const normalized = normalizeScope(scope);
  const store = (db as unknown as { aiMemory?: any }).aiMemory;
  if (!store) return []; // Phase 0 migration not applied yet; chat stays stable.
  const rows = await store.findMany({
    where: {
      scopeType: normalized.scopeType,
      scopeId: normalized.scopeId,
      assistant: normalized.assistant,
      namespace: normalized.namespace,
      status: "active",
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

/** Write one explicit fact. Server-side only; the model never calls this as a tool. */
export async function commitMemory(input: MemoryWriteInput): Promise<MemoryFact> {
  const normalized = normalizeScope(input.scope);
  const store = (db as unknown as { aiMemory?: any }).aiMemory;
  if (!store) throw new Error("AI memory table is not available in this database");
  const row = await store.upsert({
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
    },
    update: {
      category: input.category ?? "fact",
      value: JSON.stringify(input.value),
      sourceType: input.sourceType ?? "user_explicit",
      confidence: input.confidence ?? 0.8,
      status: "active",
    },
  });
  return toFact(row);
}

/** Tombstone one fact and block re-learning from old chats by key. */
export async function forgetMemory(scope: MemoryScope, key: string): Promise<void> {
  const normalized = normalizeScope(scope);
  const store = (db as unknown as { aiMemory?: any }).aiMemory;
  if (!store) return;
  await store.updateMany({
    where: {
      scopeType: normalized.scopeType,
      scopeId: normalized.scopeId,
      assistant: normalized.assistant,
      namespace: normalized.namespace,
      key,
    },
    data: { status: "deleted" },
  });
}

/** At cap, drop the lowest-priority facts. Full merge logic lands with Phase 0. */
export async function compressMemory(scope: MemoryScope, tokenCap = MEMORY_TOKEN_CAP_DEFAULT): Promise<number> {
  const facts = await readMemory(scope, Number.MAX_SAFE_INTEGER);
  if (facts.length <= 20) return 0;
  const retained = facts.slice(0, 20);
  const tokenTotal = retained.reduce((sum, f) => sum + Math.ceil((f.key.length + f.value.length) / 4), 0);
  if (tokenTotal <= tokenCap) return 0;
  for (const fact of facts.slice(20)) await forgetMemory(scope, fact.key);
  return facts.length - 20;
}
