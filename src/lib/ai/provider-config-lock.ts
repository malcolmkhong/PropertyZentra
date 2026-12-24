/**
 * [INPUT]: depends on Prisma transaction and a fixed PostgreSQL advisory-lock key
 * [OUTPUT]: exports withProviderConfigLock
 * [POS]: server-only serialization boundary for provider configuration writes across API, AI tools, model sync and custom-provider services
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */
import { db } from "@/lib/core/db";
import type { Prisma } from "@prisma/client";

const PROVIDER_CONFIG_LOCK_KEY = 2026122301;

/**
 * Serialize provider-configuration mutations across app instances. The callback
 * receives the transaction client; every read and write in the critical section
 * must use it so the advisory lock and writes share one connection and one commit.
 */
export async function withProviderConfigLock<T>(work: (tx: Prisma.TransactionClient) => Promise<T>): Promise<T> {
  return db.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(${PROVIDER_CONFIG_LOCK_KEY})`;
    return work(tx);
  });
}
