/**
 * [INPUT]: depends on Prisma AiProviderSelection row and legacy Setting aiProvider read fallback
 * [OUTPUT]: exports getSelectedProviderId and setSelectedProviderId
 * [POS]: server-only platform provider selection store; settings API, AI tool and runtime resolve selection through it
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */
import { db } from "@/lib/core/db";
import type { Prisma } from "@prisma/client";

const SELECTION_ID = "default";

function clientOf(client?: Prisma.TransactionClient) {
  return client ?? db;
}

/** Read the selected provider id; legacy Setting row is a pre-migration read fallback only. */
export async function getSelectedProviderId(client?: Prisma.TransactionClient): Promise<string> {
  const c = clientOf(client);
  const row = await c.aiProviderSelection.findUnique({ where: { id: SELECTION_ID }, select: { providerId: true } });
  if (row) return row.providerId;
  const legacy = await c.setting.findUnique({ where: { key: "aiProvider" }, select: { value: true } });
  return legacy?.value ?? "";
}

/** Persist the selected provider id atomically; callers validate the id first. */
export async function setSelectedProviderId(
  providerId: string,
  client?: Prisma.TransactionClient,
): Promise<void> {
  const c = clientOf(client);
  await c.aiProviderSelection.upsert({
    where: { id: SELECTION_ID },
    update: { providerId },
    create: { id: SELECTION_ID, providerId },
  });
}
