/**
 * [INPUT]: depends on requireAdminFresh, access-audit collector, date-range parsing, CSV serializer and audit log
 * [OUTPUT]: GET /api/admin/data/access-audit — filtered audit rows or server-side CSV export
 * [POS]: admin-only audit endpoint under admin data; auth and response formatting only, collection lives in src/features/access-audit
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */
import { NextRequest, NextResponse } from "next/server";
import { requireAdminFresh } from "@/lib/auth/server/session";
import { collectAccessAuditRows, type AccessAuditFilters, type AccessAuditSource } from "@/features/access-audit";
import { auditLog } from "@/lib/core/audit";
import { buildCsv } from "@/lib/core/csv";
import { malaysiaDayRange, malaysiaIsoDate } from "@/lib/core/format";

export const dynamic = "force-dynamic";

function text(value: string | null): string {
  return value?.trim() ?? "";
}

function parseLimit(value: string | null): number {
  const parsed = Number(value ?? 200);
  return Number.isFinite(parsed) ? Math.min(500, Math.max(1, Math.floor(parsed))) : 200;
}

function parseScope(value: string | null): AccessAuditSource | "" {
  const normalized = text(value).toUpperCase();
  return normalized === "MEMORY" || normalized === "KB" || normalized === "SYSTEM" ? normalized : "";
}

/** Calendar dates are Malaysia days; full ISO timestamps are accepted as instants. */
function parseDate(value: string | null, bound: "from" | "to"): Date | null {
  const trimmed = text(value);
  if (!trimmed) return null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
    const range = malaysiaDayRange(trimmed);
    if (!range) return null;
    return bound === "from" ? range.start : range.end;
  }
  const date = new Date(trimmed);
  return Number.isNaN(date.getTime()) ? null : date;
}

/** GET /api/admin/data/access-audit?actorId=&action=&from=&to=&scope=&limit=200|500|format=csv */
export async function GET(req: NextRequest) {
  const { user, error } = await requireAdminFresh();
  if (error) return error;

  const params = req.nextUrl.searchParams;
  const filters: AccessAuditFilters = {
    actorId: text(params.get("actorId")),
    action: text(params.get("action")).toLowerCase(),
    from: parseDate(params.get("from"), "from"),
    to: parseDate(params.get("to"), "to"),
    scope: parseScope(params.get("scope")),
  };

  if (params.get("format") === "csv") {
    const { rows } = await collectAccessAuditRows(filters, 10000);
    const headers = ["createdAt", "source", "action", "actorId", "scopeType", "scopeId", "namespace", "key", "reason", "detail"];
    const csvRows = rows.map((row) => [
      row.createdAt, row.source, row.action, row.actorId, row.scopeType, row.scopeId,
      row.namespace, row.key, row.reason, row.detail,
    ]);
    await auditLog({
      source: "admin",
      action: "access_audit_export",
      message: `Access audit exported as CSV (${rows.length} row(s)) by ${user.name}`,
      meta: { rows: rows.length, by: user.name, adminId: user.id, scope: filters.scope || null },
    });
    return new NextResponse(buildCsv(headers, csvRows), {
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="propertyzentra-access-audit-${malaysiaIsoDate(new Date())}.csv"`,
        "Cache-Control": "no-store",
      },
    });
  }

  const limit = parseLimit(params.get("limit"));
  const { rows, warnings } = await collectAccessAuditRows(filters, limit);
  return NextResponse.json({ rows, warnings });
}
