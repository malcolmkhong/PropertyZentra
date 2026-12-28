/**
 * [INPUT]: depends on Prisma ChatSession/ChatMessage/AiChatSummary/ChatArchive/SystemLog/Setting, archive service, and R2 storage
 * [OUTPUT]: exports runChatArchiveRetention, archiveRoleForAssistant, CHAT_ARCHIVE_RETENTION_SETTING and CHAT_ARCHIVE_EXPIRY_SETTING for the approved CHAT_ARCHIVE_RETENTION job
 * [POS]: owning feature handler for configurable chat retention and archive expiry; archives and verifies INVESTOR/AGENT chats in R2 before deleting source rows, deletes old MEMBER chats locally, and expires old ACTIVE archives after their R2 object deletes
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */
import { db } from "@/lib/core/db";
import { archiveRoleForAssistant } from "@/lib/automation/cloud-retention";
import { archiveChatSession, expireChatArchive, verifyChatArchive } from "./service";

export { archiveRoleForAssistant } from "@/lib/automation/cloud-retention";

export const CHAT_ARCHIVE_RETENTION_SETTING = {
  key: "retentionChatHistoryDays",
  value: "90",
  label: "Chat history retained before cloud archive or account deletion (days)",
} as const;

export const CHAT_ARCHIVE_EXPIRY_SETTING = {
  key: "retentionChatArchiveDays",
  value: "90",
  label: "Archived chat retained in cloud storage before expiry cleanup (days)",
} as const;

const DEFAULT_CUTOFF_DAYS = Number(CHAT_ARCHIVE_RETENTION_SETTING.value);
const DEFAULT_ARCHIVE_EXPIRY_DAYS = Number(CHAT_ARCHIVE_EXPIRY_SETTING.value);
const DEFAULT_BATCH_SIZE = 50;
const MAX_CUTOFF_DAYS = 3650;
const DAY_MS = 24 * 60 * 60 * 1000;

export type ChatArchiveRetentionOptions = {
  now?: Date;
  cutoffDays?: number;
  archiveExpiryDays?: number;
  batchSize?: number;
};

export type ChatArchiveRetentionResult = {
  note: string;
  archived: number;
  expired: number;
  purged: number;
  memberPurged: number;
  failed: number;
  cutoffDays: number;
  archiveExpiryDays: number;
};

function boundedInteger(value: unknown, fallback: number, min: number, max: number, label: string): number {
  if (value === undefined || value === null) return fallback;
  const parsed = typeof value === "number" ? value : Number(value);
  if (!Number.isInteger(parsed) || parsed < min || parsed > max) {
    throw new Error(`${label} must be a whole number between ${min} and ${max}`);
  }
  return parsed;
}

async function readRetentionDays(setting: { key: string; value: string }): Promise<number> {
  try {
    const row = await db.setting.findUnique({
      where: { key: setting.key },
      select: { value: true },
    });
    const parsed = Number(row?.value);
    if (Number.isInteger(parsed) && parsed >= 1 && parsed <= MAX_CUTOFF_DAYS) return parsed;
  } catch {
    // Missing Setting table or read failure uses the reviewed default.
  }
  return Number(setting.value);
}

async function deleteSessionRows(sessionId: string): Promise<void> {
  await db.$transaction([
    db.aiChatSummary.deleteMany({ where: { chatSessionId: sessionId } }),
    db.chatMessage.deleteMany({ where: { sessionId } }),
    db.chatSession.deleteMany({ where: { id: sessionId } }),
  ]);
}

export async function runChatArchiveRetention(
  options: ChatArchiveRetentionOptions = {},
): Promise<ChatArchiveRetentionResult> {
  const now = options.now instanceof Date && !Number.isNaN(options.now.getTime()) ? options.now : new Date();
  const cutoffDays = options.cutoffDays === undefined
    ? await readRetentionDays(CHAT_ARCHIVE_RETENTION_SETTING)
    : boundedInteger(options.cutoffDays, DEFAULT_CUTOFF_DAYS, 1, MAX_CUTOFF_DAYS, "cutoffDays");
  const archiveExpiryDays = options.archiveExpiryDays === undefined
    ? await readRetentionDays(CHAT_ARCHIVE_EXPIRY_SETTING)
    : boundedInteger(options.archiveExpiryDays, DEFAULT_ARCHIVE_EXPIRY_DAYS, 1, MAX_CUTOFF_DAYS, "archiveExpiryDays");
  const batchSize = boundedInteger(options.batchSize, DEFAULT_BATCH_SIZE, 1, 200, "batchSize");
  const cutoff = new Date(now.getTime() - cutoffDays * DAY_MS);
  const expiryCutoff = new Date(now.getTime() - archiveExpiryDays * DAY_MS);

  const candidates = await db.chatSession.findMany({
    where: {
      assistant: { in: ["AGENT", "INVESTOR", "MEMBER"] },
      lastMessageAt: { lt: cutoff },
    },
    orderBy: { lastMessageAt: "asc" },
    take: batchSize,
    select: { id: true, userId: true, assistant: true, lastMessageAt: true },
  });

  let archived = 0;
  let purged = 0;
  let memberPurged = 0;
  let expired = 0;
  const failures: string[] = [];

  for (const session of candidates) {
    if (session.assistant === "MEMBER") {
      try {
        await deleteSessionRows(session.id);
        purged += 1;
        memberPurged += 1;
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        failures.push(`${session.id}: ${message}`);
        await db.systemLog
          .create({
            data: {
              level: "ERROR",
              source: "archive-retention",
              action: "member_retention_failed",
              message: `Member chat session ${session.id} kept because retention delete failed: ${message}`,
            },
          })
          .catch(() => {});
      }
      continue;
    }

    const role = archiveRoleForAssistant(session.assistant);
    if (!role) continue;
    try {
      const result = await archiveChatSession({ sessionId: session.id });
      await verifyChatArchive(result.archiveId);
      await deleteSessionRows(session.id);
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

  const expiryCandidates = await db.chatArchive.findMany({
    where: { status: "ACTIVE", createdAt: { lt: expiryCutoff } },
    orderBy: { createdAt: "asc" },
    take: batchSize,
    select: { id: true, tenantId: true, role: true, sessionId: true },
  });
  for (const archive of expiryCandidates) {
    try {
      await expireChatArchive(archive.id);
      expired += 1;
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      failures.push(`${archive.id}: ${message}`);
      await db.systemLog
        .create({
          data: {
            level: "ERROR",
            source: "archive-retention",
            action: "archive_expiry_failed",
            message: `Chat archive ${archive.id} kept because expiry cleanup failed: ${message}`,
          },
        })
        .catch(() => {});
    }
  }

  const note = `Archived ${archived}, expired ${expired} and purged ${purged} chat session(s) older than ${cutoffDays} days (member local deletes=${memberPurged}, archive expiry=${archiveExpiryDays} days); failures=${failures.length}.`;
  if (purged > 0 || expired > 0) {
    await db.systemLog
      .create({
        data: {
          level: "INFO",
          source: "archive-retention",
          action: "purged",
          message: note,
          meta: JSON.stringify({ archived, expired, purged, memberPurged, failures: failures.length, cutoffDays, archiveExpiryDays }),
        },
      })
      .catch(() => {});
  }
  if (failures.length > 0) {
    throw new Error(`${failures.length} session(s) or archive(s) kept because archive, expiry or retention failed; first: ${failures[0]}`);
  }
  return { note, archived, expired, purged, memberPurged, failed: 0, cutoffDays, archiveExpiryDays };
}
