/**
 * [INPUT]: depends on AiDataConsent table and PDPA consent types
 * [OUTPUT]: exports consent status read/update services with audit-safe metadata
 * [POS]: governance layer for AI memory / analytics / training / cross-border consent
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */
import { db } from "@/lib/core/db";

export const CONSENT_TYPES = ["AI_MEMORY", "AI_PRODUCT_ANALYSIS", "AI_PROCESSING_INTERNAL", "MODEL_TRAINING", "CROSS_BORDER_AI"] as const;
export type ConsentType = (typeof CONSENT_TYPES)[number];

export type ConsentView = {
  consentType: ConsentType;
  status: "ACTIVE" | "WITHDRAWN" | "EXPIRED" | "MISSING";
  policyVersion: string | null;
  source: string | null;
  grantedAt: string | null;
  withdrawnAt: string | null;
  expiresAt: string | null;
};

function store() {
  return (db as unknown as { aiDataConsent?: any }).aiDataConsent ?? null;
}

function toView(row: any): ConsentView {
  return {
    consentType: row.consentType as ConsentType,
    status: row.status as ConsentView["status"],
    policyVersion: row.policyVersion,
    source: row.source,
    grantedAt: row.grantedAt?.toISOString() ?? null,
    withdrawnAt: row.withdrawnAt?.toISOString() ?? null,
    expiresAt: row.expiresAt?.toISOString() ?? null,
  };
}

const missing = (consentType: ConsentType): ConsentView => ({ consentType, status: "MISSING", policyVersion: null, source: null, grantedAt: null, withdrawnAt: null, expiresAt: null });

export async function getConsents(userId: string): Promise<ConsentView[]> {
  const table = store();
  if (!table) return CONSENT_TYPES.map(missing);
  try {
    const rows = await table.findMany({ where: { userId }, take: 20 });
    const byType = new Map<string, ConsentView>(rows.map((row: any) => [row.consentType, toView(row)]));
    return CONSENT_TYPES.map((type) => byType.get(type) ?? missing(type));
  } catch {
    return CONSENT_TYPES.map(missing);
  }
}

export async function setConsent(userId: string, consentType: ConsentType, active: boolean, policyVersion: string, source = "settings"): Promise<{ ok: boolean; error?: string; consent?: ConsentView }> {
  if (!(CONSENT_TYPES as readonly string[]).includes(consentType)) return { ok: false, error: "Unknown consent type" };
  if (!policyVersion.trim()) return { ok: false, error: "policyVersion is required" };
  const table = store();
  if (!table) return { ok: false, error: "Consent table is not available in this database yet" };
  try {
    const row = await table.upsert({
      where: { userId_consentType: { userId, consentType } },
      create: {
        userId,
        consentType,
        status: active ? "ACTIVE" : "WITHDRAWN",
        policyVersion,
        source,
        grantedAt: active ? new Date() : null,
        withdrawnAt: active ? null : new Date(),
      },
      update: {
        status: active ? "ACTIVE" : "WITHDRAWN",
        policyVersion,
        source,
        grantedAt: active ? new Date() : undefined,
        withdrawnAt: active ? null : new Date(),
      },
    });
    return { ok: true, consent: toView(row) };
  } catch {
    return { ok: false, error: "Consent table is not available in this database yet" };
  }
}
