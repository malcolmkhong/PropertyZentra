/**
 * [INPUT]: depends on Prisma `db`, active-scope predicate and member services from ./read-memory, and scope normalization from ./permissions
 * [OUTPUT]: exports countActiveMemory(), listActiveMemory() and forgetSessionMemory() for the dock badge and chat context memory tab
 * [POS]: server-only active-memory query helper beside read-memory; owns active count and session-scoped read/forget without changing draft visibility
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */
import type { PrismaClient } from "@prisma/client";
import { db } from "@/lib/core/db";
import type { MemoryScope, MemoryServiceView } from "./types";
import { normalizeScope } from "./permissions";
import { activeWhere, forgetMemory, listMemory } from "./read-memory";

type ActiveMemoryStore = Partial<Pick<PrismaClient, "aiMemory">>["aiMemory"];

function activeRows(): ActiveMemoryStore {
  return (db as unknown as Partial<Pick<PrismaClient, "aiMemory">>).aiMemory;
}

/** Count active, non-expired facts across the supplied scopes for the dock memory status badge. */
export async function countActiveMemory(scopes: readonly MemoryScope[], now = new Date()): Promise<number> {
  const rows = activeRows();
  if (!rows) return 0;
  const normalized = scopes.map(normalizeScope).filter((scope) => scope.scopeId);
  if (normalized.length === 0) return 0;
  return rows.count({
    where: {
      ...activeWhere(now),
      AND: [{
        OR: normalized.map((scope) => ({
          scopeType: scope.scopeType,
          scopeId: scope.scopeId,
          assistant: scope.assistant,
          namespace: scope.namespace,
        })),
      }],
    },
  });
}

/** List active, non-expired facts in the caller-approved read scopes for the context panel. */
export async function listActiveMemory(
  scopes: readonly MemoryScope[],
  caller: { id: string; role: string; agencyId?: string | null; agencySharingEnabled?: boolean },
  now = new Date(),
): Promise<MemoryServiceView[]> {
  const rows: MemoryServiceView[] = [];
  for (const scope of scopes) {
    const listed = await listMemory(scope, caller);
    rows.push(...listed.filter((fact) => fact.status === "active" && (!fact.expiresAt || new Date(fact.expiresAt).getTime() > now.getTime())));
  }
  return rows.sort((first, second) => second.updatedAt.localeCompare(first.updatedAt));
}

/** Tombstone every non-deleted fact learned from one chat session inside its write scope. */
export async function forgetSessionMemory(scope: MemoryScope, sessionId: string, actorId?: string, reason?: string): Promise<number> {
  const store = activeRows();
  if (!store) return 0;
  const normalized = normalizeScope(scope);
  const rows = await store.findMany({
    where: {
      scopeType: normalized.scopeType,
      scopeId: normalized.scopeId,
      assistant: normalized.assistant,
      namespace: normalized.namespace,
      sourceChatId: sessionId,
      status: { not: "deleted" },
    },
    select: { key: true },
  });
  for (const row of rows) await forgetMemory(normalized, row.key, actorId, reason);
  return rows.length;
}

