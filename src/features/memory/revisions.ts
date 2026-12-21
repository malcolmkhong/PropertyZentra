/**
 * [INPUT]: depends on Prisma db, PrismaClient/transaction types and MemoryRow from ./types
 * [OUTPUT]: exports recordMemoryRevision() for immutable per-mutation snapshots
 * [POS]: revision writer of src/features/memory; skips cleanly before migration and serializes non-transaction retries
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */
import type { Prisma, PrismaClient } from "@prisma/client";
import { db } from "@/lib/core/db";
import type { MemoryRow } from "./types";

type DbClient = PrismaClient | Prisma.TransactionClient;

export type MemoryRevisionInput = {
  client?: DbClient;
  memoryId: string;
  action: string;
  row: MemoryRow;
  reason?: string | null;
  actorType?: string;
  actorId?: string | null;
};

function snapshotValue(row: MemoryRow): string {
  return typeof row.value === "string" ? row.value : JSON.stringify(row.value ?? "");
}

/** Append one immutable snapshot; callers inside a transaction pass their tx client. */
export async function recordMemoryRevision(input: MemoryRevisionInput): Promise<number | null> {
  const client: DbClient = input.client ?? db;
  const rows = client.aiMemoryRevision;
  if (!rows) return null;
  const actorType = input.actorType ?? (input.actorId ? "USER" : "SYSTEM");
  const attempts = input.client ? 1 : 3;
  for (let attempt = 0; attempt < attempts; attempt += 1) {
    try {
      const latest = await rows.findFirst({
        where: { memoryId: input.memoryId },
        orderBy: { revision: "desc" },
        select: { revision: true },
      });
      const revision = (latest?.revision ?? 0) + 1;
      await rows.create({
        data: {
          memoryId: input.memoryId,
          revision,
          action: input.action,
          status: input.row.status,
          key: input.row.key,
          value: snapshotValue(input.row),
          category: input.row.category,
          confidence: input.row.confidence,
          sourceType: input.row.sourceType,
          sourceChatId: input.row.sourceChatId ?? null,
          sourceMessageId: input.row.sourceMessageId ?? null,
          expiresAt: input.row.expiresAt ?? null,
          deletedAt: input.row.deletedAt ?? null,
          supersededBy: input.row.supersededBy ?? null,
          reason: input.reason ?? null,
          actorType,
          actorId: input.actorId ?? null,
        },
      });
      return revision;
    } catch (error) {
      if (attempt === attempts - 1) throw error;
    }
  }
  return null;
}
