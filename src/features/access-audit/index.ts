/**
 * [INPUT]: depends on Prisma `db` (or an injected client for tests) and audit tables AiMemoryEvent/KbChange/SystemLog
 * [OUTPUT]: exports AccessAuditSource, AccessAuditRow, AccessAuditFilters and collectAccessAuditRows()
 * [POS]: read-only collector for the admin access-audit route; isolates missing-table and query failures as generic warnings and redacts secret-like text
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */
import { db } from "@/lib/core/db";

export type AccessAuditSource = "MEMORY" | "KB" | "SYSTEM";

export type AccessAuditRow = {
  id: string;
  source: AccessAuditSource;
  action: string;
  actorId: string | null;
  scopeType: string | null;
  scopeId: string | null;
  namespace: string | null;
  key: string | null;
  reason: string | null;
  detail: string | null;
  createdAt: string;
};

export type AccessAuditFilters = {
  actorId: string;
  action: string;
  from: Date | null;
  to: Date | null;
  scope: AccessAuditSource | "";
};

function parseMeta(raw: string | null | undefined): Record<string, unknown> {
  if (!raw) return {};
  try {
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed as Record<string, unknown> : {};
  } catch {
    return {};
  }
}

function firstString(meta: Record<string, unknown>, keys: string[]): string | null {
  for (const key of keys) {
    const value = meta[key];
    if (typeof value === "string" && value.trim()) return value;
  }
  return null;
}

/** Remove credential-shaped tokens before audit rows leave the admin API or CSV. */
export function scrubAuditText(value: string | null): string | null {
  if (!value) return value;
  return value
    .replace(/Bearer\s+[A-Za-z0-9._~+/=-]+/gi, "Bearer [redacted]")
    .replace(/\b(?:sk|pk|rk|rq_live|rq_test)[-_][A-Za-z0-9_-]{6,}\b/gi, "[redacted]")
    .replace(/((?:api[_-]?key|token|secret|password)\s*[=:]\s*)[^\s,;]+/gi, "$1[redacted]");
}

export async function collectAccessAuditRows(
  filters: AccessAuditFilters,
  limit: number,
  client: Record<string, any> = db as unknown as Record<string, any>,
): Promise<{ rows: AccessAuditRow[]; warnings: string[] }> {
  const dateFilter = filters.from || filters.to
    ? { createdAt: { ...(filters.from ? { gte: filters.from } : {}), ...(filters.to ? { lte: filters.to } : {}) } }
    : {};
  const warnings: string[] = [];
  const rows: AccessAuditRow[] = [];
  const include = (source: AccessAuditSource) => !filters.scope || filters.scope === source;

  if (include("MEMORY")) {
    const memory = client.aiMemoryEvent;
    if (memory) {
      try {
        const found = await memory.findMany({
          where: {
            ...dateFilter,
            ...(filters.actorId ? { actorId: filters.actorId } : {}),
            ...(filters.action ? { action: { contains: filters.action, mode: "insensitive" } } : {}),
          },
          orderBy: { createdAt: "desc" },
          take: limit,
        });
        rows.push(...found.map((row: any) => ({
          id: `memory:${row.id}`,
          source: "MEMORY" as const,
          action: row.action,
          actorId: row.actorId ?? null,
          scopeType: row.scopeType ?? null,
          scopeId: row.scopeId ?? null,
          namespace: row.namespace ?? null,
          key: row.key ?? null,
          reason: scrubAuditText(row.reason ?? null),
          detail: null,
          createdAt: row.createdAt.toISOString(),
        })));
      } catch {
        warnings.push("Memory audit events are unavailable.");
      }
    } else {
      warnings.push("Memory audit table is unavailable.");
    }
  }

  if (include("KB")) {
    const kbChanges = client.kbChange;
    if (kbChanges) {
      try {
        const found = await kbChanges.findMany({
          where: {
            ...dateFilter,
            ...(filters.actorId ? { actorId: filters.actorId } : {}),
            ...(filters.action ? { action: { contains: filters.action, mode: "insensitive" } } : {}),
          },
          orderBy: { createdAt: "desc" },
          take: limit,
        });
        rows.push(...found.map((row: any) => ({
          id: `kb:${row.id}`,
          source: "KB" as const,
          action: row.action,
          actorId: row.actorId ?? null,
          scopeType: "KB",
          scopeId: row.documentId ?? null,
          namespace: null,
          key: null,
          reason: scrubAuditText(row.reason ?? null),
          detail: null,
          createdAt: row.createdAt.toISOString(),
        })));
      } catch {
        warnings.push("Knowledge base changes are unavailable.");
      }
    } else {
      warnings.push("Knowledge base change table is unavailable.");
    }
  }

  if (include("SYSTEM")) {
    const systemLogs = client.systemLog;
    if (systemLogs) {
      try {
        const found = await systemLogs.findMany({
          where: {
            level: "AUDIT",
            ...dateFilter,
            ...(filters.action ? { action: { contains: filters.action, mode: "insensitive" } } : {}),
          },
          orderBy: { createdAt: "desc" },
          take: filters.actorId ? Math.min(5000, Math.max(limit * 10, 1000)) : limit,
        });
        rows.push(...found.map((row: any) => {
          const meta = parseMeta(row.meta);
          const actorId = firstString(meta, ["actorId", "adminId"]);
          const targetId = firstString(meta, ["userId", "targetId", "requestId"]);
          const reason = firstString(meta, ["reason"]);
          if (filters.actorId && actorId !== filters.actorId) return null;
          return {
            id: `system:${row.id}`,
            source: "SYSTEM" as const,
            action: row.action ?? row.source,
            actorId,
            scopeType: row.source ?? null,
            scopeId: targetId,
            namespace: null,
            key: null,
            reason: scrubAuditText(reason),
            detail: scrubAuditText(row.message ?? null),
            createdAt: row.createdAt.toISOString(),
          };
        }).filter((row: AccessAuditRow | null): row is AccessAuditRow => row !== null));
      } catch {
        warnings.push("System audit events are unavailable.");
      }
    } else {
      warnings.push("System log table is unavailable.");
    }
  }

  rows.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  return { rows: rows.slice(0, limit), warnings };
}
