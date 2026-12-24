/**
 * [INPUT]: depends on Prisma AiProviderCredential rows and the provider secret box
 * [OUTPUT]: exports credential record/read/write/delete helpers and masking helpers for the single provider credential store
 * [POS]: server-only credential persistence layer; callers hold provider-config lock for writes
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */
import { db } from "@/lib/core/db";
import type { Prisma } from "@prisma/client";
import { decryptProviderSecret, encryptProviderSecret, maskProviderSecret } from "./providers/secret-box";

export type ProviderCredential = {
  providerId: string;
  encryptedKey: string;
  keyVersion: number;
  updatedAt: string;
};

function clientOf(client?: Prisma.TransactionClient) {
  return client ?? db;
}

export async function getProviderCredentialRecord(
  providerId: string,
  client?: Prisma.TransactionClient,
): Promise<ProviderCredential | null> {
  const row = await clientOf(client).aiProviderCredential.findUnique({ where: { providerId } });
  if (!row) return null;
  return { ...row, updatedAt: row.updatedAt.toISOString() };
}

export async function getProviderCredentialsMap(
  client?: Prisma.TransactionClient,
): Promise<Map<string, ProviderCredential>> {
  const rows = await clientOf(client).aiProviderCredential.findMany();
  return new Map(rows.map((row) => [row.providerId, { ...row, updatedAt: row.updatedAt.toISOString() }]));
}

/** Decrypt one stored key; malformed ciphertext throws so the caller fails closed. */
export function decryptProviderCredential(record: Pick<ProviderCredential, "encryptedKey"> | null | undefined): string {
  if (!record?.encryptedKey) return "";
  return decryptProviderSecret(record.encryptedKey);
}

export async function setProviderCredential(
  providerId: string,
  plain: string,
  client?: Prisma.TransactionClient,
): Promise<void> {
  const c = clientOf(client);
  const value = plain.trim();
  if (!value) {
    await c.aiProviderCredential.deleteMany({ where: { providerId } });
    return;
  }
  const encryptedKey = encryptProviderSecret(value);
  await c.aiProviderCredential.upsert({
    where: { providerId },
    update: { encryptedKey, keyVersion: 1 },
    create: { providerId, encryptedKey, keyVersion: 1 },
  });
}

export async function removeProviderCredential(
  providerId: string,
  client?: Prisma.TransactionClient,
): Promise<void> {
  await clientOf(client).aiProviderCredential.deleteMany({ where: { providerId } });
}

export function maskProviderApiKey(plain: string): string {
  return maskProviderSecret(plain);
}
