/**
 * [INPUT]: requireAdminFresh guard, owner consent checks, ChatSession lookup, processLatestChatSessionMemory service and auditLog
 * [OUTPUT]: POST /api/admin/data/memory/consolidate — reason-gated manual consolidation for one user-owned memory row
 * [POS]: admin governance trigger for memory consolidation; never returns raw memory values and audits admin actor and scope
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */
import { NextRequest, NextResponse } from "next/server";
import { requireAdminFresh } from "@/lib/auth/server/session";
import { db } from "@/lib/core/db";
import { hasActiveConsent } from "@/features/consent";
import { processLatestChatSessionMemory } from "@/features/memory";
import type { MemoryAccessLevel, MemoryAssistant, MemoryScopeType } from "@/features/memory";
import { auditLog } from "@/lib/core/audit";

export const dynamic = "force-dynamic";

const USER_SCOPES = ["MEMBER", "INVESTOR", "AGENT", "ADMIN_PERSONAL"];
const CHAT_ASSISTANT: Record<string, string> = { MEMBER: "MEMBER", INVESTOR: "MEMBER", AGENT: "AGENT", ADMIN_PERSONAL: "ADMIN" };

function text(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

export async function POST(req: NextRequest) {
  const { user, error } = await requireAdminFresh();
  if (error) return error;
  const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  const memoryId = text(body.memoryId);
  const reason = text(body.reason);
  if (!memoryId) return NextResponse.json({ ok: false, error: "Memory id is required" }, { status: 400 });
  if (reason.length < 4) return NextResponse.json({ ok: false, error: "A support reason is required" }, { status: 400 });
  const row = await db.aiMemory.findUnique({ where: { id: memoryId } });
  if (!row) return NextResponse.json({ ok: false, error: "Memory record not found" }, { status: 404 });
  if (!USER_SCOPES.includes(row.scopeType) || !row.scopeId) {
    return NextResponse.json({ ok: false, error: "Consolidation is available only for user-owned memory scopes" }, { status: 400 });
  }
  if (!(await hasActiveConsent(row.scopeId, "AI_PROCESSING_INTERNAL")) || !(await hasActiveConsent(row.scopeId, "AI_MEMORY"))) {
    return NextResponse.json({ ok: false, error: "The account owner has withdrawn the required AI consent" }, { status: 403 });
  }
  const chatAssistant = CHAT_ASSISTANT[row.scopeType] ?? "MEMBER";
  const session = await db.chatSession.findFirst({
    where: { userId: row.scopeId, assistant: chatAssistant },
    orderBy: { lastMessageAt: "desc" },
    select: { id: true, assistant: true },
  });
  if (!session) return NextResponse.json({ ok: false, error: "No chat session is available for this memory scope" }, { status: 404 });
  const scope = {
    scopeType: row.scopeType as MemoryScopeType,
    scopeId: row.scopeId,
    assistant: row.assistant as MemoryAssistant,
    namespace: row.namespace,
    accessLevel: row.accessLevel as MemoryAccessLevel,
  };
  try {
    const result = await processLatestChatSessionMemory({
      scope,
      accountId: row.scopeId,
      sessionId: session.id,
      assistant: chatAssistant,
      forceProvider: true,
    });
    await auditLog({
      source: "admin",
      action: "memory_consolidate",
      message: `Admin consolidated memory scope ${row.scopeType} by ${user.name}`,
      meta: {
        adminId: user.id,
        memoryId: row.id,
        scopeType: row.scopeType,
        namespace: row.namespace,
        reason,
        candidates: result.candidates,
        outcomes: result.outcomes.map((outcome) => ({ action: outcome.action, key: outcome.key })),
      },
    });
    return NextResponse.json({ ok: true, ...result });
  } catch {
    return NextResponse.json({ ok: false, error: "Could not consolidate memory" }, { status: 500 });
  }
}
