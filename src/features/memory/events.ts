/**
 * [INPUT]: depends on PrismaClient/transaction types and compact memory audit writes shared by consolidation
 * [OUTPUT]: exports writeMemoryEvent()
 * [POS]: audit write helper of src/features/memory; fails soft when the audit table is absent
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */
import type { Prisma, PrismaClient } from "@prisma/client";

type DbClient = PrismaClient | Prisma.TransactionClient;

export type MemoryEventInput = {
  scopeType: string;
  scopeId: string | null;
  namespace: string;
  key?: string | null;
  action: string;
  actorType: string;
  actorId?: string | null;
  chatSessionId?: string | null;
  reason?: string | null;
  meta?: Record<string, unknown>;
};

export async function writeMemoryEvent(client: DbClient, input: MemoryEventInput): Promise<void> {
  const rows = client.aiMemoryEvent;
  if (!rows) return;
  await rows.create({
    data: {
      scopeType: input.scopeType,
      scopeId: input.scopeId,
      namespace: input.namespace,
      key: input.key ?? null,
      action: input.action,
      actorType: input.actorType,
      actorId: input.actorId ?? null,
      chatSessionId: input.chatSessionId ?? null,
      reason: input.reason ?? null,
      meta: input.meta ? JSON.stringify(input.meta) : undefined,
    },
  });
}
