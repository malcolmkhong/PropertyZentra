/**
 * [INPUT]: depends on admin session, listAdminMemory/admin memory services, CSV serializer, pagination and audit log
 * [OUTPUT]: GET paginated/filtered memory list or CSV export; POST detail; PATCH edit; DELETE forget
 * [POS]: admin-only memory governance API; CSV export carries masked values only and every detail read is reason-gated
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */
import { NextRequest, NextResponse } from "next/server";
import { requireAdminFresh } from "@/lib/auth/server/session";
import { forgetAdminMemory, getAdminMemory, listAdminMemory, updateAdminMemory, type MemoryScopeType } from "@/features/memory";
import { readPagination } from "@/lib/core/pagination";
import { buildCsv } from "@/lib/core/csv";
import { auditLog } from "@/lib/core/audit";
import { malaysiaIsoDate } from "@/lib/core/format";

export const dynamic = "force-dynamic";

const SCOPE_TYPES: readonly MemoryScopeType[] = ["VISITOR", "MEMBER", "INVESTOR", "AGENT", "AGENCY", "ADMIN_PERSONAL", "PLATFORM_WORK"];

function text(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

function bodyRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : {};
}

export async function GET(req: NextRequest) {
  const { user, error } = await requireAdminFresh();
  if (error) return error;
  const params = req.nextUrl.searchParams;
  const scopeType = text(params.get("scopeType"));
  const filters = {
    ...(SCOPE_TYPES.includes(scopeType as MemoryScopeType) ? { scopeType: scopeType as MemoryScopeType } : {}),
    namespace: text(params.get("namespace")) || undefined,
    status: text(params.get("status")) || undefined,
    search: text(params.get("search")) || undefined,
  };

  if (params.get("format") === "csv") {
    const result = await listAdminMemory({ ...filters, limit: 5000, offset: 0 });
    const headers = [
      "id", "scopeType", "scopeId", "assistant", "namespace", "key", "category", "sourceType",
      "confidence", "status", "accessLevel", "valueMasked", "valueLength", "createdAt", "updatedAt",
      "lastUsedAt", "expiresAt",
    ];
    const rows = result.memories.map((memory) => [
      memory.id, memory.scopeType, memory.scopeId, memory.assistant, memory.namespace, memory.key,
      memory.category, memory.sourceType, memory.confidence, memory.status, memory.accessLevel,
      memory.valueMasked, memory.valueLength, memory.createdAt, memory.updatedAt, memory.lastUsedAt, memory.expiresAt,
    ]);
    await auditLog({
      source: "admin",
      action: "memory_export",
      message: `Memory governance exported as CSV (${rows.length} row(s)) by ${user.name}`,
      meta: { rows: rows.length, by: user.name, adminId: user.id },
    });
    return new NextResponse(buildCsv(headers, rows), {
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="propertyzentra-memory-governance-${malaysiaIsoDate(new Date())}.csv"`,
        "Cache-Control": "no-store",
      },
    });
  }

  const { page, pageSize, skip } = readPagination(params, { defaultPageSize: 25, maxPageSize: 200 });
  const result = await listAdminMemory({ ...filters, limit: pageSize, offset: skip });
  return NextResponse.json({ memories: result.memories, total: result.total, page, pageSize });
}

export async function POST(req: NextRequest) {
  const { user, error } = await requireAdminFresh();
  if (error) return error;
  const body = bodyRecord(await req.json().catch(() => ({})));
  const result = await getAdminMemory(text(body.id), user.id, text(body.reason));
  return NextResponse.json(result, { status: result.ok ? 200 : 400 });
}

export async function PATCH(req: NextRequest) {
  const { user, error } = await requireAdminFresh();
  if (error) return error;
  const body = bodyRecord(await req.json().catch(() => ({})));
  const result = await updateAdminMemory(text(body.id), user.id, text(body.reason), body.value);
  return NextResponse.json(result, { status: result.ok ? 200 : 400 });
}

export async function DELETE(req: NextRequest) {
  const { user, error } = await requireAdminFresh();
  if (error) return error;
  const body = bodyRecord(await req.json().catch(() => ({})));
  const result = await forgetAdminMemory(text(body.id), user.id, text(body.reason));
  return NextResponse.json(result, { status: result.ok ? 200 : 400 });
}
