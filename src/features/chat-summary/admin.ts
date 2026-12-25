/**
 * [INPUT]: depends on Prisma AiChatSummary/ChatSession reads, fresh owner AI_PROCESSING_INTERNAL consent and auditLog
 * [OUTPUT]: exports listAdminChatSummaries() and getAdminChatSummary() for the admin summary inspection screen
 * [POS]: bounded admin governance layer of src/features/chat-summary; detail reads require a reason and write an audit row without storing summary text
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */
import { db } from "@/lib/core/db";
import { auditLog } from "@/lib/core/audit";
import { hasActiveConsent } from "@/features/consent";

export type AdminChatSummaryRow = {
  id: string;
  chatSessionId: string;
  sessionTitle: string;
  assistant: string;
  userId: string | null;
  fromMessageId: string | null;
  toMessageId: string | null;
  tokenEstimate: number;
  status: string;
  messageCount: number;
  createdAt: string;
};

export type AdminChatSummaryDetail = AdminChatSummaryRow & {
  summary: string;
};

export async function listAdminChatSummaries(filters: {
  status?: string; search?: string; assistant?: string; limit?: number; offset?: number;
} = {}): Promise<{ summaries: AdminChatSummaryRow[]; total: number; limit: number; offset: number }> {
  const limit = Math.max(1, Math.min(filters.limit ?? 25, 200));
  const offset = Math.max(0, Math.floor(filters.offset ?? 0));
  const where: Record<string, unknown> = {
    ...(filters.status ? { status: filters.status } : {}),
    ...(filters.search?.trim() ? { chatSessionId: { contains: filters.search.trim(), mode: "insensitive" } } : {}),
  };
  if (filters.assistant) {
    const sessions = await db.chatSession.findMany({ where: { assistant: filters.assistant }, select: { id: true }, take: 1000 });
    where.chatSessionId = { in: sessions.map((session) => session.id) };
  }
  try {
    const [rows, total] = await Promise.all([
      db.aiChatSummary.findMany({
        where,
        orderBy: { createdAt: "desc" },
        skip: offset,
        take: limit,
        select: { id: true, chatSessionId: true, fromMessageId: true, toMessageId: true, tokenEstimate: true, status: true, createdAt: true },
      }),
      db.aiChatSummary.count({ where }),
    ]);
    const sessionIds = rows.map((row) => row.chatSessionId);
    const sessions = sessionIds.length > 0
      ? await db.chatSession.findMany({
          where: { id: { in: sessionIds } },
          select: { id: true, title: true, assistant: true, userId: true, messageCount: true },
        })
      : [];
    const byId = new Map(sessions.map((session) => [session.id, session]));
    return {
      summaries: rows.map((row) => {
        const session = byId.get(row.chatSessionId);
        return {
          id: row.id,
          chatSessionId: row.chatSessionId,
          sessionTitle: session?.title ?? "Deleted chat",
          assistant: session?.assistant ?? "UNKNOWN",
          userId: session?.userId ?? null,
          fromMessageId: row.fromMessageId,
          toMessageId: row.toMessageId,
          tokenEstimate: row.tokenEstimate,
          status: row.status,
          messageCount: session?.messageCount ?? 0,
          createdAt: row.createdAt.toISOString(),
        };
      }),
      total,
      limit,
      offset,
    };
  } catch {
    return { summaries: [], total: 0, limit, offset };
  }
}

export async function getAdminChatSummary(
  id: string,
  actorId: string,
  reason: string,
): Promise<{ ok: boolean; summary?: AdminChatSummaryDetail; error?: string }> {
  if (reason.trim().length < 4) return { ok: false, error: "A support reason is required" };
  try {
    const row = await db.aiChatSummary.findUnique({ where: { id } });
    if (!row) return { ok: false, error: "Chat summary not found" };
    const session = await db.chatSession.findUnique({
      where: { id: row.chatSessionId },
      select: { id: true, title: true, assistant: true, userId: true, messageCount: true },
    });
    if (!session) return { ok: false, error: "Chat session not found" };
    if (!(await hasActiveConsent(session.userId, "AI_PROCESSING_INTERNAL"))) {
      return { ok: false, error: "The account owner has withdrawn Internal AI processing consent" };
    }
    await auditLog({
      source: "admin",
      action: "chat_summary_inspect",
      message: `Admin inspected chat summary ${row.id} for session ${session.id}`,
      meta: { adminId: actorId, summaryId: row.id, sessionId: session.id, assistant: session.assistant, reason: reason.trim() },
    });
    return {
      ok: true,
      summary: {
        id: row.id,
        chatSessionId: row.chatSessionId,
        sessionTitle: session.title,
        assistant: session.assistant,
        userId: session.userId,
        fromMessageId: row.fromMessageId,
        toMessageId: row.toMessageId,
        tokenEstimate: row.tokenEstimate,
        status: row.status,
        messageCount: session.messageCount,
        createdAt: row.createdAt.toISOString(),
        summary: row.summary,
      },
    };
  } catch {
    return { ok: false, error: "Chat summary tables are not available in this database yet" };
  }
}
