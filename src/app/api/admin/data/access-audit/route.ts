/**
 * [INPUT]: depends on requireAdminFresh, Prisma access audit tables and date filtering from query params
 * [OUTPUT]: GET /api/admin/data/access-audit — admin-only audit rows from memory, KB and system events
 * [POS]: read-only governance endpoint under admin data; never writes and never returns secret values
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */
import { NextRequest, NextResponse } from "next/server";
import { requireAdminFresh } from "@/lib/auth/server/session";
import { db } from "@/lib/core/db";

export const dynamic = "force-dynamic";

type AuditSource = "MEMORY" | "KB" | "SYSTEM";

type AuditRow = {
  id: string;
  source: AuditSource;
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

function text(value: string | null): string {
  return value?.trim() ?? "";
}

function parseLimit(value: string | null): number {
  const parsed = Number(value ?? 200);
  return Number.isFinite(parsed) ? Math.min(500, Math.max(1, Math.floor(parsed))) : 200;
}

function parseDate(value: string | null): Date | null {
  const trimmed = text(value);
  if (!trimmed) return null;
  const date = new Date(trimmed);
  return Number.isNaN(date.getTime()) ? null : date;
}

/** GET /api/admin/data/access-audit?actorId=&action=&from=&to=&limit=200 */
export async function GET(req: NextRequest) {
  const { error } = await requireAdminFresh();
  if (error) return error;

  const params = req.nextUrl.searchParams;
  const actorId = text(params.get("actorId"));
  const action = text(params.get("action")).toLowerCase();
  const from = parseDate(params.get("from"));
  const to = parseDate(params.get("to"));
  const limit = parseLimit(params.get("limit"));
  const dateFilter = from || to
    ? { createdAt: { ...(from ? { gte: from } : {}), ...(to ? { lte: to } : {}) } }
    : {};

  const client = db as unknown as Record<string, any>;
  const warnings: string[] = [];
  const rows: AuditRow[] = [];

  const memory = client.aiMemoryEvent;
  if (memory) {
    try {
      const found = await memory.findMany({
        where: {
          ...dateFilter,
          ...(actorId ? { actorId } : {}),
          ...(action ? { action: { contains: action, mode: "insensitive" } } : {}),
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
        reason: row.reason ?? null,
        detail: null,
        createdAt: row.createdAt.toISOString(),
      })));
    } catch {
      warnings.push("Memory audit events are unavailable.");
    }
  } else {
    warnings.push("Memory audit table is unavailable.");
  }

  const kbChanges = client.kbChange;
  if (kbChanges) {
    try {
      const found = await kbChanges.findMany({
        where: {
          ...dateFilter,
          ...(actorId ? { actorId } : {}),
          ...(action ? { action: { contains: action, mode: "insensitive" } } : {}),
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
        reason: row.reason ?? null,
        detail: null,
        createdAt: row.createdAt.toISOString(),
      })));
    } catch {
      warnings.push("Knowledge base changes are unavailable.");
    }
  } else {
    warnings.push("Knowledge base change table is unavailable.");
  }

  const systemLogs = client.systemLog;
  if (systemLogs) {
    try {
      const found = await systemLogs.findMany({
        where: {
          level: "AUDIT",
          ...dateFilter,
          ...(action ? { action: { contains: action, mode: "insensitive" } } : {}),
        },
        orderBy: { createdAt: "desc" },
        take: limit,
      });
      rows.push(...found.map((row: any) => ({
        id: `system:${row.id}`,
        source: "SYSTEM" as const,
        action: row.action ?? row.source,
        actorId: null,
        scopeType: row.source ?? null,
        scopeId: null,
        namespace: null,
        key: null,
        reason: null,
        detail: row.message ?? null,
        createdAt: row.createdAt.toISOString(),
      })));
    } catch {
      warnings.push("System audit events are unavailable.");
    }
  } else {
    warnings.push("System log table is unavailable.");
  }

  rows.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  return NextResponse.json({ rows: rows.slice(0, limit), warnings });
}
