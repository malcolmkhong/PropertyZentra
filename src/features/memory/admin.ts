/**
 * [INPUT]: depends on AiMemory / AiMemoryEvent tables and centralized scope resolver
 * [OUTPUT]: exports admin list/detail/edit/forget memory services
 * [POS]: governance layer of src/features/memory; sensitive reads require a reason and write audit rows
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */
import { db } from "@/lib/core/db";
import type { MemoryScopeType } from "./types";

type MemoryStore = {
  aiMemory?: any;
  aiMemoryEvent?: any;
};

function stores(): MemoryStore | null {
  const candidate = db as unknown as MemoryStore;
  return candidate.aiMemory && candidate.aiMemoryEvent ? candidate : null;
}

export type AdminMemoryView = {
  id: string;
  scopeType: string;
  scopeId: string | null;
  assistant: string;
  namespace: string;
  key: string;
  category: string;
  sourceType: string;
  confidence: number;
  status: string;
  accessLevel: string;
  valueMasked: string;
  valueLength: number;
  createdAt: string;
  updatedAt: string;
  lastUsedAt: string | null;
  expiresAt: string | null;
};

export function maskMemoryValue(value: string): string {
  const length = value.length;
  if (length === 0) return "(empty)";
  return `•••• (${length} chars)`;
}

function toView(row: any): AdminMemoryView {
  const value = typeof row.value === "string" ? row.value : JSON.stringify(row.value ?? "");
  return {
    id: row.id,
    scopeType: row.scopeType,
    scopeId: row.scopeId,
    assistant: row.assistant,
    namespace: row.namespace,
    key: row.key,
    category: row.category,
    sourceType: row.sourceType,
    confidence: row.confidence,
    status: row.status,
    accessLevel: row.accessLevel,
    valueMasked: maskMemoryValue(value),
    valueLength: value.length,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    lastUsedAt: row.lastUsedAt?.toISOString() ?? null,
    expiresAt: row.expiresAt?.toISOString() ?? null,
  };
}

async function audit(input: {
  store: MemoryStore;
  scopeType: string;
  scopeId: string | null;
  namespace: string;
  key?: string | null;
  action: string;
  actorId: string;
  reason?: string;
  meta?: Record<string, unknown>;
}): Promise<void> {
  await input.store.aiMemoryEvent.create({
    data: {
      scopeType: input.scopeType,
      scopeId: input.scopeId,
      namespace: input.namespace,
      key: input.key ?? null,
      action: input.action,
      actorType: "ADMIN",
      actorId: input.actorId,
      reason: input.reason ?? null,
      meta: input.meta ? JSON.stringify(input.meta) : null,
    },
  });
}

export async function listAdminMemory(filters: { scopeType?: MemoryScopeType; namespace?: string; status?: string; limit?: number } = {}): Promise<AdminMemoryView[]> {
  const store = stores();
  if (!store) return [];
  try {
    const rows = await store.aiMemory.findMany({
      where: {
        ...(filters.scopeType ? { scopeType: filters.scopeType } : {}),
        ...(filters.namespace ? { namespace: filters.namespace } : {}),
        ...(filters.status ? { status: filters.status } : {}),
      },
      orderBy: { updatedAt: "desc" },
      take: Math.max(1, Math.min(filters.limit ?? 100, 200)),
    });
    return rows.map(toView);
  } catch {
    return [];
  }
}

export async function getAdminMemory(id: string, actorId: string, reason: string): Promise<{ ok: boolean; memory?: AdminMemoryView & { value: string }; error?: string }> {
  if (reason.trim().length < 4) return { ok: false, error: "A support reason is required" };
  const store = stores();
  if (!store) return { ok: false, error: "Memory tables are not available in this database yet" };
  try {
    const row = await store.aiMemory.findUnique({ where: { id } });
    if (!row) return { ok: false, error: "Memory record not found" };
    await audit({ store, scopeType: row.scopeType, scopeId: row.scopeId, namespace: row.namespace, key: row.key, action: "admin_access", actorId, reason });
    const value = typeof row.value === "string" ? row.value : JSON.stringify(row.value ?? "");
    return { ok: true, memory: { ...toView(row), value } };
  } catch {
    return { ok: false, error: "Memory tables are not available in this database yet" };
  }
}

export async function updateAdminMemory(id: string, actorId: string, reason: string, value: unknown): Promise<{ ok: boolean; error?: string }> {
  if (reason.trim().length < 4) return { ok: false, error: "A support reason is required" };
  const store = stores();
  if (!store) return { ok: false, error: "Memory tables are not available in this database yet" };
  try {
    const row = await store.aiMemory.findUnique({ where: { id } });
    if (!row) return { ok: false, error: "Memory record not found" };
    const serialized = JSON.stringify(value);
    await store.aiMemory.update({ where: { id }, data: { value: serialized, sourceType: "user_edit", status: "active" } });
    await audit({ store, scopeType: row.scopeType, scopeId: row.scopeId, namespace: row.namespace, key: row.key, action: "edited", actorId, reason, meta: { valueLength: serialized.length } });
    return { ok: true };
  } catch {
    return { ok: false, error: "Memory tables are not available in this database yet" };
  }
}

export async function forgetAdminMemory(id: string, actorId: string, reason: string): Promise<{ ok: boolean; error?: string }> {
  if (reason.trim().length < 4) return { ok: false, error: "A deletion reason is required" };
  const store = stores();
  if (!store) return { ok: false, error: "Memory tables are not available in this database yet" };
  try {
    const row = await store.aiMemory.findUnique({ where: { id } });
    if (!row) return { ok: false, error: "Memory record not found" };
    await store.aiMemory.update({ where: { id }, data: { status: "deleted" } });
    await audit({ store, scopeType: row.scopeType, scopeId: row.scopeId, namespace: row.namespace, key: row.key, action: "forgotten", actorId, reason });
    return { ok: true };
  } catch {
    return { ok: false, error: "Memory tables are not available in this database yet" };
  }
}
