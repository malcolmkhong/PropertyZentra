/**
 * [INPUT]: depends on Prisma governance tables, Setting retention cutoffs and SystemLog
 * [OUTPUT]: exports DATA_GOVERNANCE_RETENTION_JOB_KEY, retention settings/defaults, and runDataGovernanceRetention() with markedExpired and per-table deletion counts
 * [POS]: owning handler for the owner-approved daily governance retention job; sweeps expired active memory then deletes only bounded old deleted/expired rows and aged revisions, honoring explicit deletedAt with legacy updatedAt fallback
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */
import { db } from "@/lib/core/db";

export const DATA_GOVERNANCE_RETENTION_JOB_KEY = "DATA_GOVERNANCE_RETENTION";

export const DATA_RETENTION_SETTINGS = [
  { key: "retentionMemoryDeletedDays", value: "90", label: "Deleted memory tombstones kept before cleanup (days)" },
  { key: "retentionMemoryExpiredDays", value: "30", label: "Expired memory facts kept after expiry before cleanup (days)" },
  { key: "retentionAuditDays", value: "365", label: "Audit log rows kept before cleanup (days)" },
  { key: "retentionUsageDays", value: "365", label: "AI usage ledger rows kept before cleanup (days)" },
  { key: "retentionConsentDays", value: "365", label: "Withdrawn or expired consent rows kept before cleanup (days)" },
] as const;

export type RetentionSettingKey = (typeof DATA_RETENTION_SETTINGS)[number]["key"];

export const DATA_RETENTION_DEFAULTS: Record<RetentionSettingKey, number> = Object.fromEntries(
  DATA_RETENTION_SETTINGS.map((setting) => [setting.key, Number(setting.value)]),
) as Record<RetentionSettingKey, number>;

export type DataGovernanceRetentionOptions = {
  now?: Date;
  batchSize?: number;
  maxBatches?: number;
};

export type DataGovernanceRetentionResult = {
  note: string;
  days: Record<RetentionSettingKey, number>;
  deleted: Record<string, number>;
  markedExpired: number;
  totalDeleted: number;
  remaining: boolean;
};

const DAY_MS = 24 * 60 * 60 * 1000;
const DEFAULT_BATCH_SIZE = 250;
const DEFAULT_MAX_BATCHES = 20;

function boundedInteger(value: unknown, fallback: number, min: number, max: number, label: string): number {
  if (value === undefined || value === null) return fallback;
  const parsed = typeof value === "number" ? value : Number(value);
  if (!Number.isInteger(parsed) || parsed < min || parsed > max) {
    throw new Error(`${label} must be a whole number between ${min} and ${max}`);
  }
  return parsed;
}

async function readRetentionDays(): Promise<Record<RetentionSettingKey, number>> {
  const days = { ...DATA_RETENTION_DEFAULTS };
  try {
    const rows = await db.setting.findMany({
      where: { key: { in: DATA_RETENTION_SETTINGS.map((setting) => setting.key) } },
      select: { key: true, value: true },
    });
    for (const row of rows) {
      const parsed = Number(row.value);
      if (Number.isInteger(parsed) && parsed >= 1 && parsed <= 3650 && row.key in days) {
        days[row.key as RetentionSettingKey] = parsed;
      }
    }
  } catch {
    // Missing Setting table or read failure uses the reviewed defaults.
  }
  return days;
}

function cutoff(now: Date, days: number): Date {
  return new Date(now.getTime() - days * DAY_MS);
}

type RetentionRow = { id: string };
type RetentionWhere = Record<string, unknown>;
type RetentionDelegate = {
  findMany(args: { where: RetentionWhere; select: { id: true }; orderBy: { id: "asc" }; take: number }): Promise<RetentionRow[]>;
  findFirst(args: { where: RetentionWhere; select: { id: true } }): Promise<RetentionRow | null>;
  deleteMany(args: { where: { id: { in: string[] } } }): Promise<{ count: number }>;
  updateMany(args: { where: { id: { in: string[] }; status: string }; data: { status: string } }): Promise<{ count: number }>;
};

async function deleteInBatches(
  delegate: RetentionDelegate,
  where: RetentionWhere,
  batchSize: number,
  maxBatches: number,
): Promise<{ deleted: number; remaining: boolean }> {
  if (!delegate) return { deleted: 0, remaining: false };
  let deleted = 0;
  for (let batch = 0; batch < maxBatches; batch += 1) {
    const rows = await delegate.findMany({
      where,
      select: { id: true },
      orderBy: { id: "asc" },
      take: batchSize,
    });
    if (rows.length === 0) return { deleted, remaining: false };
    const result = await delegate.deleteMany({ where: { id: { in: rows.map((row) => row.id) } } });
    deleted += result.count ?? 0;
    if (rows.length < batchSize) return { deleted, remaining: false };
  }
  const more = await delegate.findFirst({ where, select: { id: true } });
  return { deleted, remaining: Boolean(more) };
}

/** Flip active facts whose expiry has passed to expired before the deletion pass. */
async function expireActiveInBatches(
  delegate: RetentionDelegate,
  now: Date,
  batchSize: number,
  maxBatches: number,
): Promise<{ marked: number; remaining: boolean }> {
  if (!delegate) return { marked: 0, remaining: false };
  const where = { status: "active", expiresAt: { lte: now } };
  let marked = 0;
  for (let batch = 0; batch < maxBatches; batch += 1) {
    const rows = await delegate.findMany({
      where,
      select: { id: true },
      orderBy: { id: "asc" },
      take: batchSize,
    });
    if (rows.length === 0) return { marked, remaining: false };
    const result = await delegate.updateMany({
      where: { id: { in: rows.map((row) => row.id) }, status: "active" },
      data: { status: "expired" },
    });
    marked += result.count ?? 0;
    if (rows.length < batchSize) return { marked, remaining: false };
  }
  const more = await delegate.findFirst({ where, select: { id: true } });
  return { marked, remaining: Boolean(more) };
}

/**
 * Daily bounded cleanup for governance data. Active memory and active consents are never touched;
 * every deletion uses an explicit status + age predicate and batch cap so reruns are safe.
 */
export async function runDataGovernanceRetention(
  options: DataGovernanceRetentionOptions = {},
): Promise<DataGovernanceRetentionResult> {
  const now = options.now instanceof Date && !Number.isNaN(options.now.getTime()) ? options.now : new Date();
  const batchSize = boundedInteger(options.batchSize, DEFAULT_BATCH_SIZE, 1, 1000, "batchSize");
  const maxBatches = boundedInteger(options.maxBatches, DEFAULT_MAX_BATCHES, 1, 100, "maxBatches");
  const days = await readRetentionDays();
  const deletedCutoff = cutoff(now, days.retentionMemoryDeletedDays);
  const expiredCutoff = cutoff(now, days.retentionMemoryExpiredDays);
  const auditCutoff = cutoff(now, days.retentionAuditDays);
  const usageCutoff = cutoff(now, days.retentionUsageDays);
  const consentCutoff = cutoff(now, days.retentionConsentDays);
  const client = db;

  const deleted: Record<string, number> = {};
  let remaining = false;
  const markedOutcome = await expireActiveInBatches(client.aiMemory, now, batchSize, maxBatches);
  const markedExpired = markedOutcome.marked;
  if (markedOutcome.remaining) remaining = true;
  const prune = async (name: string, delegate: RetentionDelegate, where: RetentionWhere) => {
    const outcome = await deleteInBatches(delegate, where, batchSize, maxBatches);
    deleted[name] = outcome.deleted;
    if (outcome.remaining) remaining = true;
  };

  await prune("memoryDeleted", client.aiMemory, {
    status: "deleted",
    OR: [
      { deletedAt: { lt: deletedCutoff } },
      { deletedAt: null, updatedAt: { lt: deletedCutoff } },
    ],
  });
  await prune("memoryExpired", client.aiMemory, {
    status: "expired",
    OR: [
      { expiresAt: { lt: expiredCutoff } },
      { expiresAt: null, updatedAt: { lt: expiredCutoff } },
    ],
  });
  await prune("aiMemoryEvent", client.aiMemoryEvent, { createdAt: { lt: auditCutoff } });
  await prune("aiMemoryRevision", client.aiMemoryRevision, { createdAt: { lt: auditCutoff } });
  await prune("kbChange", client.kbChange, { createdAt: { lt: auditCutoff } });
  await prune("systemLogAudit", client.systemLog, { level: "AUDIT", createdAt: { lt: auditCutoff } });
  await prune("aiUsageLog", client.aiUsageLog, { createdAt: { lt: usageCutoff } });
  await prune("consentWithdrawn", client.aiDataConsent, { status: "WITHDRAWN", withdrawnAt: { lt: consentCutoff } });
  await prune("consentExpired", client.aiDataConsent, { status: "EXPIRED", expiresAt: { lt: consentCutoff } });

  const totalDeleted = Object.values(deleted).reduce((sum, count) => sum + count, 0);
  const deletedSummary = Object.entries(deleted).map(([key, count]) => `${key}=${count}`).join(", ");
  const note = `Data governance retention: marked ${markedExpired} expired fact(s), deleted ${totalDeleted} row(s) (${deletedSummary})${remaining ? "; batch limit reached, more rows remain for the next run" : ""}.`;

  if (totalDeleted > 0 || markedExpired > 0 || remaining) {
    await db.systemLog.create({
      data: {
        level: "INFO",
        source: "data-retention",
        action: "pruned",
        message: note,
        meta: JSON.stringify({ days, deleted, markedExpired, totalDeleted, remaining }),
      },
    }).catch(() => undefined);
  }

  return { note, days, deleted, markedExpired, totalDeleted, remaining };
}
