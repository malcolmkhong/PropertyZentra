/**
 * [INPUT]: depends on requireActiveUser, auditLog and owner-scoped archive list/restore services
 * [OUTPUT]: GET lists the caller's personal/agency active archives; POST restores one archive owned by the caller
 * [POS]: account archive HTTP boundary for authorized AGENT/INVESTOR history recovery; never accepts a caller-supplied owner id
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */
import { NextRequest, NextResponse } from "next/server";
import { requireActiveUser } from "@/lib/auth/server/session";
import { auditLog } from "@/lib/core/audit";
import { listOwnedChatArchives, restoreOwnedChatArchive } from "@/features/archive";

export const dynamic = "force-dynamic";

const ROLES = new Set(["AGENT", "INVESTOR"]);

export async function GET(req: NextRequest) {
  const { user, error } = await requireActiveUser();
  if (error) return error;
  const roleParam = req.nextUrl.searchParams.get("role");
  const role = roleParam && ROLES.has(roleParam) ? (roleParam as "AGENT" | "INVESTOR") : undefined;
  const query = (req.nextUrl.searchParams.get("q") ?? "").trim().slice(0, 100);
  try {
    const archives = await listOwnedChatArchives({ userId: user.id, role, query });
    return NextResponse.json({ archives });
  } catch (e) {
    console.error("GET /api/account/chat-archives", e);
    return NextResponse.json({ error: "Failed to load chat archives" }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  const { user, error } = await requireActiveUser();
  if (error) return error;
  const body = (await req.json().catch(() => ({}))) as { archiveId?: unknown };
  const archiveId = typeof body.archiveId === "string" ? body.archiveId.trim() : "";
  if (!archiveId) return NextResponse.json({ error: "archiveId is required" }, { status: 400 });
  try {
    const { payload, ownerType } = await restoreOwnedChatArchive({ archiveId, userId: user.id });
    await auditLog({
      source: "api",
      action: "chat_archive_restore",
      message: `Account restored chat archive ${archiveId}`,
      meta: {
        archiveId,
        sessionId: payload.sessionId,
        ownerType,
        role: payload.role,
        schema: payload.schema,
        userId: user.id,
      },
    });
    return NextResponse.json({ ok: true, archive: payload });
  } catch (e) {
    const message = e instanceof Error ? e.message : "Restore failed";
    if (message === "Archive not found or not accessible") {
      return NextResponse.json({ error: message }, { status: 404 });
    }
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
