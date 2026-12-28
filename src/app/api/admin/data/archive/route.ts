/**
 * [INPUT]: depends on requireAdminFresh and the encrypted archive service
 * [OUTPUT]: GET lists archives; POST restores one verified archive
 * [POS]: admin-only archive governance API; no public restore path
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */
import { NextRequest, NextResponse } from "next/server";
import { requireAdminFresh } from "@/lib/auth/server/session";
import { auditLog } from "@/lib/core/audit";
import { db } from "@/lib/core/db";
import { restoreChatArchive } from "@/features/archive";

export const dynamic = "force-dynamic";

export async function GET() {
  const { error } = await requireAdminFresh();
  if (error) return error;
  const rows = await db.chatArchive.findMany({ orderBy: { createdAt: "desc" }, take: 200 });
  return NextResponse.json({
    archives: rows.map((row) => ({
      id: row.id,
      tenantId: row.tenantId,
      role: row.role,
      sessionId: row.sessionId,
      objectKey: row.objectKey,
      checksum: row.checksum,
      byteLength: row.byteLength,
      status: row.status,
      restoredAt: row.restoredAt?.toISOString() ?? null,
      createdAt: row.createdAt.toISOString(),
    })),
  });
}

export async function POST(req: NextRequest) {
  const { user, error } = await requireAdminFresh();
  if (error) return error;
  const body = (await req.json().catch(() => ({}))) as { archiveId?: unknown };
  const archiveId = typeof body.archiveId === "string" ? body.archiveId.trim() : "";
  if (!archiveId) return NextResponse.json({ error: "archiveId is required" }, { status: 400 });
  try {
    const payload = await restoreChatArchive(archiveId);
    await auditLog({
      source: "admin",
      action: "chat_archive_restore",
      message: `Restored chat archive ${archiveId}`,
      meta: {
        archiveId,
        sessionId: payload.sessionId,
        tenantId: payload.tenantId,
        ownerType: payload.ownerType ?? "USER",
        role: payload.role,
        schema: payload.schema,
        by: user.name,
        adminId: user.id,
      },
    });
    return NextResponse.json({ ok: true, archive: payload });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "Restore failed" }, { status: 400 });
  }
}
