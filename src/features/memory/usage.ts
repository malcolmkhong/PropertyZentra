/**
 * [INPUT]: depends on Prisma db from @/lib/core/db and MemoryScope from ./types
 * [OUTPUT]: exports recordMemoryUsage()
 * [POS]: retrieval usage counter module of src/features/memory; raw UPDATE bumps counters without moving updatedAt
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */
import { Prisma } from "@prisma/client";
import { db } from "@/lib/core/db";
import { normalizeScope } from "./permissions";
import type { MemoryScope } from "./types";

/**
 * Bump retrieval counters for facts actually placed in a prompt. Raw UPDATE on purpose:
 * Prisma's updatedAt stamp must stay the edit time, not the last read time.
 */
export async function recordMemoryUsage(scope: MemoryScope, ids: string[], now = new Date()): Promise<number> {
  if (!(db as unknown as { aiMemory?: unknown }).aiMemory || ids.length === 0) return 0;
  const normalized = normalizeScope(scope);
  const unique = [...new Set(ids)];
  if (unique.length === 0) return 0;
  try {
    const result = await db.$executeRaw`
      UPDATE "AiMemory"
      SET "lastUsedAt" = ${now}, "useCount" = "useCount" + 1
      WHERE "id" IN (${Prisma.join(unique)})
        AND "scopeType" = ${normalized.scopeType}
        AND "scopeId" = ${normalized.scopeId}
        AND "assistant" = ${normalized.assistant}
        AND "namespace" = ${normalized.namespace}
        AND "status" = 'active'
        AND ("expiresAt" IS NULL OR "expiresAt" > ${now})
    `;
    return Number(result) || 0;
  } catch {
    return 0;
  }
}
