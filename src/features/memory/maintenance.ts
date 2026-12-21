/**
 * [INPUT]: depends on Prisma db, readMemory and forgetMemory from ./read-memory
 * [OUTPUT]: exports expireMemory() and compressMemory()
 * [POS]: maintenance helpers of src/features/memory kept separate from the core read/write service
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */
import type { PrismaClient } from "@prisma/client";
import { db } from "@/lib/core/db";
import type { MemoryScope } from "./types";
import { normalizeScope } from "./permissions";
import { MEMORY_TOKEN_CAP_DEFAULT, forgetMemory, readMemory } from "./read-memory";

/** Mark expired active facts once, keeping the rows for admin audit. */
export async function expireMemory(scope?: MemoryScope): Promise<number> {
  const store = db as unknown as { aiMemory?: PrismaClient["aiMemory"] };
  if (!store.aiMemory) return 0;
  const normalized = scope ? normalizeScope(scope) : null;
  const result = await store.aiMemory.updateMany({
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
