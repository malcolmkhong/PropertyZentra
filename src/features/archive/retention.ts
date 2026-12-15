/**
 * [INPUT]: depends on Prisma ChatSession/ChatMessage/AiChatSummary/ChatArchive/SystemLog, archive service, and R2 storage
 * [OUTPUT]: exports runChatArchiveRetention and archiveRoleForAssistant for the approved CHAT_ARCHIVE_RETENTION job
 * [POS]: owning feature handler for 90-day chat retention; archives and verifies R2 copies before deleting source rows
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */
import { db } from "@/lib/core/db";
import type { ArchiveRole } from "@/lib/automation/cloud-retention";
import { archiveChatSession, verifyChatArchive } from "./service";

const DEFAULT_CUTOFF_DAYS = 90;
const DEFAULT_BATCH_SIZE = 50;

export type ChatArchiveRetentionOptions = {
  now?: Date;
  cutoffDays?: number;
  batchSize?: number;
};

export type ChatArchiveRetentionResult = {
  note: string;
  archived: number;
  purged: number;
  failed: number;
};

export function archiveRoleForAssistant(assistant: string): ArchiveRole | null {
  if (assistant === "AGENT") return "AGENT";
  if (assistant === "MEMBER" || assistant === "INVESTOR") return "INVESTOR";
  return null;
}

function boundedInteger(value: unknown, fallback: number, min: number, max: number, label: string): number {
  if (value === undefined || value === null) return fallback;
  const parsed = typeof value === "number" ? value : Number(value);
  if (!Number.isInteger(parsed) || parsed < min || parsed > max) {
    throw new Error(`${label} must be a whole number between ${min} and ${max}`);
  }
  return parsed;
}

export async function runChatArchiveRetention(
  options: ChatArchiveRetentionOptions = {},
): Promise<ChatArchiveRetentionResult> {
  const now = options.now instanceof Date && !Number.isNaN(options.now.getTime()) ? options.now : new Date();
  const cutoffDays = boundedInteger(options.cutoffDays, DEFAULT_CUTOFF_DAYS, 1, 3650, "cutoffDays");
  const batchSize = boundedInteger(options.batchSize, DEFAULT_BATCH_SIZE, 1, 200, "batchSize");
  const cutoff = new Date(now.getTime() - cutoffDays * 24 * 60 * 60 * 1000);

  const candidates = await db.chatSession.findMany({
    where: {
      assistant: { in: ["AGENT", "MEMBER", "INVESTOR"] },
      lastMessageAt: { lt: cutoff },
    },
    orderBy: { lastMessageAt: "asc" },
    take: batchSize,
    select: { id: true, userId: true, assistant: true, lastMessageAt: true },
  });

  let archived = 0;
  let purged = 0;
  const failures: string[] = [];

  for (const session of candidates) {
    const role = archiveRoleForAssistant(session.assistant);
    if (!role) continue;
    try {
      const result = await archiveChatSession({ sessionId: session.id, tenantId: session.userId, role });
      await verifyChatArchive(result.archiveId);
      await db.$transaction([
        db.aiChatSummary.deleteMany({ where: { chatSessionId: session.id } }),
        db.chatMessage.deleteMany({ where: { sessionId: session.id } }),
        db.chatSession.deleteMany({ where: { id: session.id } }),
      ]);
      archived += 1;
      purged += 1;
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      failures.push(`${session.id}: ${message}`);
      await db.systemLog
        .create({
          data: {
            level: "ERROR",
            source: "archive-retention",
            action: "archive_failed",
            message: `Chat session ${session.id} kept because archive failed: ${message}`,
          },
        })
        .catch(() => {});
    }
  }

  const note = `Archived and purged ${purged} chat session(s) older than ${cutoffDays} days; failures=${failures.length}.`;
  if (purged > 0) {
    await db.systemLog
      .create({
        data: { level: "INFO", source: "archive-retention", action: "purged", message: note },
      })
      .catch(() => {});
  }
  if (failures.length > 0) {
    throw new Error(`${failures.length} session(s) kept because archive failed; first: ${failures[0]}`);
  }
  return { note, archived, purged, failed: 0 };
}
