/**
 * [INPUT]: depends on requireAdminFresh, listAdminConsents service, pagination, CSV serializer and audit log
 * [OUTPUT]: GET paginated/filtered read-only consent rows or CSV export
 * [POS]: admin-only consent audit API; never writes consent state and never returns secret values
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */
import { NextRequest, NextResponse } from "next/server";
import { requireAdminFresh } from "@/lib/auth/server/session";
import { listAdminConsents } from "@/features/consent/admin";
import { readPagination } from "@/lib/core/pagination";
import { buildCsv } from "@/lib/core/csv";
import { auditLog } from "@/lib/core/audit";
import { malaysiaIsoDate } from "@/lib/core/format";

export const dynamic = "force-dynamic";

function text(value: string | null): string {
  return value?.trim() ?? "";
}

export async function GET(req: NextRequest) {
  const { user, error } = await requireAdminFresh();
  if (error) return error;
  const params = req.nextUrl.searchParams;
  const filters = {
    search: text(params.get("search")) || undefined,
    consentType: text(params.get("consentType")) || undefined,
    status: text(params.get("status")) || undefined,
  };

  if (params.get("format") === "csv") {
    const result = await listAdminConsents({ ...filters, limit: 5000, offset: 0 });
    const headers = ["id", "userId", "consentType", "status", "policyVersion", "source", "grantedAt", "withdrawnAt", "expiresAt"];
    const rows = result.consents.map((row) => [
      row.id, row.userId, row.consentType, row.status, row.policyVersion, row.source,
      row.grantedAt, row.withdrawnAt, row.expiresAt,
    ]);
    await auditLog({
      source: "admin",
      action: "consent_export",
      message: `Consent audit exported as CSV (${rows.length} row(s)) by ${user.name}`,
      meta: { rows: rows.length, by: user.name, adminId: user.id },
    });
    return new NextResponse(buildCsv(headers, rows), {
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="propertyzentra-consent-audit-${malaysiaIsoDate(new Date())}.csv"`,
        "Cache-Control": "no-store",
      },
    });
  }

  const { page, pageSize, skip } = readPagination(params, { defaultPageSize: 50, maxPageSize: 200 });
  const result = await listAdminConsents({ ...filters, limit: pageSize, offset: skip });
  return NextResponse.json({ consents: result.consents, total: result.total, page, pageSize });
}
