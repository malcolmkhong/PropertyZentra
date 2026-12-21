/**
 * [INPUT]: depends on Prisma AiDataConsent table and consent types from ./index
 * [OUTPUT]: exports AdminConsentView, AdminConsentFilters and listAdminConsents() read-only query
 * [POS]: governance read layer for src/features/consent; filters and pages consent rows without mutating them
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */
import { db } from "@/lib/core/db";

export type AdminConsentView = {
  id: string;
  userId: string;
  consentType: string;
  status: string;
  policyVersion: string;
  source: string;
  grantedAt: string | null;
  withdrawnAt: string | null;
  expiresAt: string | null;
};

export type AdminConsentFilters = {
  search?: string;
  consentType?: string;
  status?: string;
  limit?: number;
  offset?: number;
};

const iso = (value: Date | null | undefined) => value?.toISOString() ?? null;

function toView(row: any): AdminConsentView {
  return {
    id: row.id,
    userId: row.userId,
    consentType: row.consentType,
    status: row.status,
    policyVersion: row.policyVersion,
    source: row.source,
    grantedAt: iso(row.grantedAt),
    withdrawnAt: iso(row.withdrawnAt),
    expiresAt: iso(row.expiresAt),
  };
}

export async function listAdminConsents(filters: AdminConsentFilters = {}): Promise<{
  consents: AdminConsentView[];
  total: number;
  limit: number;
  offset: number;
}> {
  const limit = Math.max(1, Math.min(filters.limit ?? 200, 5000));
  const offset = Math.max(0, Math.floor(filters.offset ?? 0));
  const table = (db as unknown as { aiDataConsent?: any }).aiDataConsent;
  if (!table) return { consents: [], total: 0, limit, offset };
  const search = filters.search?.trim();
  const where = {
    ...(filters.consentType ? { consentType: filters.consentType } : {}),
    ...(filters.status ? { status: filters.status } : {}),
    ...(search
      ? {
          OR: [
            { userId: { contains: search, mode: "insensitive" } },
            { consentType: { contains: search, mode: "insensitive" } },
            { policyVersion: { contains: search, mode: "insensitive" } },
          ],
        }
      : {}),
  };
  try {
    const [rows, total] = await Promise.all([
      table.findMany({ where, orderBy: { grantedAt: "desc" }, skip: offset, take: limit }),
      table.count({ where }),
    ]);
    return { consents: rows.map(toView), total, limit, offset };
  } catch {
    return { consents: [], total: 0, limit, offset };
  }
}
