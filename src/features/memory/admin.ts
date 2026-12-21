/**
 * [INPUT]: depends on AiMemory / AiMemoryEvent tables, centralized scope resolver, prompt screening and revision writer
 * [OUTPUT]: exports admin list/search/paginated views and detail/edit/forget services with masked revision timelines
 * [POS]: governance layer of src/features/memory; sensitive reads require a reason, write audit rows and respect AI_PROCESSING_INTERNAL consent; edits are strictly screened and stored as admin_explicit; deleted tombstones cannot be reactivated
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */
import type { Prisma, PrismaClient } from "@prisma/client";
import { db } from "@/lib/core/db";
import { hasActiveConsent } from "@/features/consent";
import { inspectUntrustedInput } from "@/lib/ai/prompt-safety";
import type { MemoryRevisionRow, MemoryRow, MemoryScopeType } from "./types";
import { recordMemoryRevision } from "./revisions";

type MemoryStore = Pick<PrismaClient, "aiMemory" | "aiMemoryEvent">;
type RevisionStore = Pick<PrismaClient, "aiMemoryRevision">;

function stores(): MemoryStore | null {
  const candidate = db as unknown as Partial<MemoryStore>;
  return candidate.aiMemory && candidate.aiMemoryEvent ? candidate as MemoryStore : null;
}

function revisionStore(): RevisionStore | null {
  const candidate = db as unknown as Partial<RevisionStore>;
  return candidate.aiMemoryRevision ? candidate as RevisionStore : null;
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

export type AdminMemoryRevisionView = {
  id: string;
  revision: number;
  action: string;
  status: string;
  key: string;
  valueMasked: string;
  valueLength: number;
  category: string;
  confidence: number;
  sourceType: string;
  reason: string | null;
  actorType: string;
  actorId: string | null;
  createdAt: string;
  deletedAt: string | null;
  supersededBy: string | null;
};

export type AdminMemoryDetail = AdminMemoryView & { value: string; revisions: AdminMemoryRevisionView[] };

function toRevisionView(row: MemoryRevisionRow): AdminMemoryRevisionView {
  const value = typeof row.value === "string" ? row.value : JSON.stringify(row.value ?? "");
  return {
    id: row.id,
    revision: row.revision,
    action: row.action,
    status: row.status,
    key: row.key,
    valueMasked: maskMemoryValue(value),
    valueLength: value.length,
    category: row.category,
    confidence: row.confidence,
    sourceType: row.sourceType,
    reason: row.reason,
    actorType: row.actorType,
    actorId: row.actorId,
    createdAt: row.createdAt.toISOString(),
    deletedAt: row.deletedAt?.toISOString() ?? null,
    supersededBy: row.supersededBy,
  };
}

export function maskMemoryValue(value: string): string {
  const length = value.length;
  if (length === 0) return "(empty)";
  return `•••• (${length} chars)`;
}

function toView(row: MemoryRow): AdminMemoryView {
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

export type AdminMemoryFilters = {
  scopeType?: MemoryScopeType;
  namespace?: string;
  status?: string;
  search?: string;
  limit?: number;
  offset?: number;
};

export type AdminMemoryList = {
  memories: AdminMemoryView[];
  total: number;
  limit: number;
  offset: number;
};

export async function listAdminMemory(filters: AdminMemoryFilters = {}): Promise<AdminMemoryList> {
  const limit = Math.max(1, Math.min(filters.limit ?? 100, 5000));
  const offset = Math.max(0, Math.floor(filters.offset ?? 0));
  const store = stores();
  if (!store) return { memories: [], total: 0, limit, offset };
  const search = filters.search?.trim();
  const where: Prisma.AiMemoryWhereInput = {
    ...(filters.scopeType ? { scopeType: filters.scopeType } : {}),
    ...(filters.namespace ? { namespace: filters.namespace } : {}),
    ...(filters.status ? { status: filters.status } : {}),
    ...(search
      ? {
          OR: [
            { key: { contains: search, mode: "insensitive" } },
            { namespace: { contains: search, mode: "insensitive" } },
            { scopeId: { contains: search, mode: "insensitive" } },
            { scopeType: { contains: search, mode: "insensitive" } },
            { category: { contains: search, mode: "insensitive" } },
            { sourceType: { contains: search, mode: "insensitive" } },
          ],
        }
      : {}),
  };
  try {
    const [rows, total] = await Promise.all([
      store.aiMemory.findMany({ where, orderBy: { updatedAt: "desc" }, skip: offset, take: limit }),
      store.aiMemory.count({ where }),
    ]);
    return { memories: rows.map(toView), total, limit, offset };
  } catch {
    return { memories: [], total: 0, limit, offset };
  }
}

/** Internal-processing consent belongs to the account that owns a private memory scope. */
async function internalProcessingAllowed(row: MemoryRow): Promise<boolean> {
  const userScoped = ["MEMBER", "INVESTOR", "AGENT", "ADMIN_PERSONAL"].includes(String(row.scopeType));
  if (!userScoped || !row.scopeId) return true;
  return hasActiveConsent(String(row.scopeId), "AI_PROCESSING_INTERNAL");
}

export async function getAdminMemory(id: string, actorId: string, reason: string): Promise<{ ok: boolean; memory?: AdminMemoryDetail; error?: string }> {
  if (reason.trim().length < 4) return { ok: false, error: "A support reason is required" };
  const store = stores();
  if (!store) return { ok: false, error: "Memory tables are not available in this database yet" };
  try {
    const row = await store.aiMemory.findUnique({ where: { id } });
    if (!row) return { ok: false, error: "Memory record not found" };
    if (!(await internalProcessingAllowed(row))) return { ok: false, error: "The account owner has withdrawn Internal AI processing consent" };
    await audit({ store, scopeType: row.scopeType, scopeId: row.scopeId, namespace: row.namespace, key: row.key, action: "admin_access", actorId, reason });
    const value = typeof row.value === "string" ? row.value : JSON.stringify(row.value ?? "");
    const revisions = revisionStore();
    const history = revisions
      ? await revisions.aiMemoryRevision.findMany({ where: { memoryId: id }, orderBy: { revision: "asc" }, take: 100 }).catch(() => [])
      : [];
    return { ok: true, memory: { ...toView(row), value, revisions: history.map(toRevisionView) } };
  } catch {
    return { ok: false, error: "Memory tables are not available in this database yet" };
  }
}

export async function updateAdminMemory(id: string, actorId: string, reason: string, value: unknown): Promise<{ ok: boolean; error?: string }> {
  if (reason.trim().length < 4) return { ok: false, error: "A support reason is required" };
  if (typeof value !== "string") return { ok: false, error: "Value must be text." };
  const text = value.trim();
  if (!text || text.length > 2000) return { ok: false, error: "Value must be 1–2000 characters." };
  const screened = inspectUntrustedInput("memory", text, 2000, { strict: true });
  if (!screened.ok) return { ok: false, error: screened.reason };
  const store = stores();
  if (!store) return { ok: false, error: "Memory tables are not available in this database yet" };
  try {
    const row = await store.aiMemory.findUnique({ where: { id } });
    if (!row) return { ok: false, error: "Memory record not found" };
    if (row.status === "deleted") return { ok: false, error: "Deleted memory tombstones cannot be reactivated" };
    if (!(await internalProcessingAllowed(row))) return { ok: false, error: "The account owner has withdrawn Internal AI processing consent" };
    const serialized = JSON.stringify(screened.text);
    const updated = await store.aiMemory.update({ where: { id }, data: { value: serialized, sourceType: "admin_explicit", status: "active", deletedAt: null } });
    await audit({ store, scopeType: row.scopeType, scopeId: row.scopeId, namespace: row.namespace, key: row.key, action: "edited", actorId, reason, meta: { valueLength: serialized.length, screened: true } });
    await recordMemoryRevision({ memoryId: id, action: "edited", row: updated, reason, actorType: "ADMIN", actorId });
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
    const updated = await store.aiMemory.update({ where: { id }, data: { status: "deleted", deletedAt: new Date() } });
    await audit({ store, scopeType: row.scopeType, scopeId: row.scopeId, namespace: row.namespace, key: row.key, action: "forgotten", actorId, reason });
    await recordMemoryRevision({ memoryId: id, action: "deleted", row: updated, reason, actorType: "ADMIN", actorId });
    return { ok: true };
  } catch {
    return { ok: false, error: "Memory tables are not available in this database yet" };
  }
}
