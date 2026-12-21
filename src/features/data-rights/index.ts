/**
 * [INPUT]: depends on db from @/lib/core/db, auditLog from @/lib/core/audit, and memory scopes from @/features/memory/permissions
 * [OUTPUT]: exports buildDataExport() and requestAccountDeletion() for the member data-rights pages and APIs; fulfilment.ts owns admin purge
 * [POS]: read/request boundary of member PDPA self-service; every query is anchored to the session user id and never hard-deletes
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */
import type {
  AiChatSummary,
  AiDataConsent,
  AiMemory,
  AiMemoryRevision,
  Appointment,
  ChatMessage,
  ChatSession,
  CreditTransaction,
  Notification,
  PriceAlert,
  Prisma,
  SavedArea,
  SavedProperty,
  SavedSearch,
} from "@prisma/client";
import { db } from "@/lib/core/db";
import { auditLog } from "@/lib/core/audit";
import { notifyAdmins } from "@/lib/notifications/notify";
import { memberMemoryScopes } from "@/features/memory/permissions";

type IsoDates<T, K extends keyof T> = Omit<T, K> & { [P in K]: string | null };

export type MemoryExportFact = Omit<AiMemory, "createdAt" | "updatedAt" | "expiresAt" | "lastUsedAt"> & {
  createdAt: string;
  updatedAt: string;
  expiresAt: string | null;
  lastUsedAt: string | null;
};

export type MemoryRevisionExport = Omit<AiMemoryRevision, "createdAt" | "expiresAt" | "deletedAt"> & {
  createdAt: string;
  expiresAt: string | null;
  deletedAt: string | null;
};

export type SavedPropertyExport = IsoDates<SavedProperty, "createdAt">;
export type SavedSearchExport = IsoDates<SavedSearch, "createdAt">;
export type SavedAreaExport = IsoDates<SavedArea, "createdAt">;
export type PriceAlertExport = IsoDates<PriceAlert, "createdAt" | "lastNotifiedAt">;
export type ChatExport = Pick<ChatSession, "id" | "assistant" | "title" | "language" | "messageCount"> & {
  createdAt: string | null;
  updatedAt: string | null;
  lastMessageAt: string | null;
};
export type MessageExport = Pick<ChatMessage, "id" | "sessionId" | "role" | "content" | "model"> & { createdAt: string | null };
export type ChatSummaryExport = Pick<AiChatSummary, "id" | "chatSessionId" | "summary" | "status"> & { createdAt: string | null };
export type ConsentExport = Pick<AiDataConsent, "consentType" | "status" | "policyVersion" | "source"> & {
  grantedAt: string | null;
  withdrawnAt: string | null;
  expiresAt: string | null;
};
export type InquiryMessageExport = { id: string; authorRole: string; authorName: string; body: string; createdAt: string | null };
export type InquiryExport = IsoDates<Omit<Prisma.InquiryGetPayload<{ include: { messages: true } }>, "messages">, "createdAt" | "updatedAt"> & {
  messages: InquiryMessageExport[];
};
export type AppointmentExport = IsoDates<Appointment, "preferredAt" | "endsAt" | "createdAt" | "updatedAt">;
export type NotificationExport = IsoDates<Notification, "createdAt" | "readAt">;
export type CreditTransactionExport = IsoDates<CreditTransaction, "createdAt">;

export type ExportSnapshot = {
  schemaVersion: 1;
  generatedAt: string;
  account: {
    id: string;
    name: string;
    email: string;
    phone: string | null;
    role: string;
    status: string;
    createdAt: string;
  };
  savedProperties: SavedPropertyExport[];
  savedSearches: SavedSearchExport[];
  savedAreas: SavedAreaExport[];
  alerts: PriceAlertExport[];
  chats: ChatExport[];
  messages: MessageExport[];
  chatSummaries: ChatSummaryExport[];
  memoryFacts: MemoryExportFact[];
  memoryRevisions: MemoryRevisionExport[];
  consents: ConsentExport[];
  enquiries: InquiryExport[];
  appointments: AppointmentExport[];
  notifications: NotificationExport[];
  creditTransactions: CreditTransactionExport[];
};

export { fulfilAccountDeletion, listDeletionRequests, type DeletionFulfilmentSummary, type DeletionRequestRecord } from "./fulfilment";

export type DeleteRequest = {
  requestId: string;
  status: "PENDING_ADMIN_REVIEW";
  accountStatus: "SUSPENDED";
  requestedAt: string;
  note: string;
};

const iso = (value: Date | null | undefined) => value?.toISOString() ?? null;

/**
 * Read one table and fall back to an empty list when the table is missing.
 * Phase 0 tables (memory, consent, summaries) are added after the first release,
 * so a member export must still succeed on a database that lacks them.
 */
async function safeFindMany<T>(read: () => Promise<T[]>): Promise<T[]> {
  try {
    return await read();
  } catch {
    return [];
  }
}

/** Resolve the authoritative User.id from the session, including a stale session id. Never trusts a client id. */
async function ownerId(user: { id: string; email: string }): Promise<string | null> {
  if (user.id) {
    const byId = await db.user.findUnique({ where: { id: user.id }, select: { id: true } });
    if (byId) return byId.id;
  }
  const byEmail = await db.user.findUnique({ where: { email: user.email }, select: { id: true } });
  return byEmail?.id ?? null;
}

/**
 * Read-only export of one member's own data. Every query uses the resolved owner id;
 * no other user's leads, messages, or enquiries are read. Auth secrets and stored
 * provider tokens are never selected.
 */
export async function buildDataExport(user: { id: string; email: string; role: string }): Promise<ExportSnapshot | null> {
  const userId = await ownerId(user);
  if (!userId) return null;

  const profile = await db.user.findUnique({
    where: { id: userId },
    select: { id: true, name: true, email: true, phone: true, role: true, status: true, createdAt: true },
  });
  if (!profile) return null;

  const scopes = memberMemoryScopes({ id: userId, role: user.role as "USER" | "AGENT" | "ADMIN" })
    .filter((scope) => scope.scopeId === userId)
    .map((scope) => ({ scopeType: scope.scopeType, scopeId: scope.scopeId, assistant: scope.assistant, namespace: scope.namespace }));

  // Each table is scoped by userId or by a chat session that belongs to userId.
  const [savedProperties, savedSearches, savedAreas, alerts, chats, memoryFacts, consents, enquiries, appointments, notifications, creditTransactions] = await Promise.all([
    safeFindMany(() => db.savedProperty.findMany({ where: { userId }, orderBy: { createdAt: "asc" } })),
    safeFindMany(() => db.savedSearch.findMany({ where: { userId }, orderBy: { createdAt: "asc" } })),
    safeFindMany(() => db.savedArea.findMany({ where: { userId }, orderBy: { createdAt: "asc" } })),
    safeFindMany(() => db.priceAlert.findMany({ where: { userId }, orderBy: { createdAt: "asc" } })),
    safeFindMany(() => db.chatSession.findMany({ where: { userId }, orderBy: { createdAt: "asc" } })),
    safeFindMany(() =>
      scopes.length
        ? db.aiMemory.findMany({
            where: { OR: scopes.map((scope) => ({ ...scope, scopeId: scope.scopeId ?? "" })) },
            orderBy: { createdAt: "asc" },
          })
        : Promise.resolve([]),
    ),
    safeFindMany(() => db.aiDataConsent.findMany({ where: { userId }, orderBy: { grantedAt: "asc" } })),
    safeFindMany(() => db.inquiry.findMany({ where: { userId }, orderBy: { createdAt: "asc" }, include: { messages: { orderBy: { createdAt: "asc" } } } })),
    safeFindMany(() => db.appointment.findMany({ where: { userId }, orderBy: { createdAt: "asc" } })),
    safeFindMany(() => db.notification.findMany({ where: { userId }, orderBy: { createdAt: "asc" } })),
    safeFindMany(() => db.creditTransaction.findMany({ where: { userId }, orderBy: { createdAt: "asc" } })),
  ]);

  const sessionIds = chats.map((chat) => chat.id);
  const memoryIds = memoryFacts.map((row) => row.id);
  const [messages, summaries, memoryRevisions] = await Promise.all([
    safeFindMany(() =>
      sessionIds.length
        ? db.chatMessage.findMany({ where: { sessionId: { in: sessionIds } }, orderBy: { createdAt: "asc" } })
        : Promise.resolve([]),
    ),
    safeFindMany(() =>
      sessionIds.length
        ? db.aiChatSummary.findMany({ where: { chatSessionId: { in: sessionIds } }, orderBy: { createdAt: "asc" } })
        : Promise.resolve([]),
    ),
    safeFindMany(() =>
      memoryIds.length
        ? db.aiMemoryRevision.findMany({ where: { memoryId: { in: memoryIds } }, orderBy: { createdAt: "asc" } })
        : Promise.resolve([]),
    ),
  ]);

  return {
    schemaVersion: 1,
    generatedAt: new Date().toISOString(),
    account: {
      id: profile.id,
      name: profile.name,
      email: profile.email,
      phone: profile.phone,
      role: profile.role,
      status: profile.status,
      createdAt: iso(profile.createdAt) ?? "",
    },
    savedProperties: savedProperties.map((row) => ({ ...row, createdAt: iso(row.createdAt) })),
    savedSearches: savedSearches.map((row) => ({ ...row, createdAt: iso(row.createdAt) })),
    savedAreas: savedAreas.map((row) => ({ ...row, createdAt: iso(row.createdAt) })),
    alerts: alerts.map((row) => ({ ...row, createdAt: iso(row.createdAt), lastNotifiedAt: iso(row.lastNotifiedAt) })),
    chats: chats.map((chat) => ({
      id: chat.id,
      assistant: chat.assistant,
      title: chat.title,
      language: chat.language,
      messageCount: chat.messageCount,
      createdAt: iso(chat.createdAt),
      updatedAt: iso(chat.updatedAt),
      lastMessageAt: iso(chat.lastMessageAt),
    })),
    messages: messages.map((message) => ({
      id: message.id,
      sessionId: message.sessionId,
      role: message.role,
      content: message.content,
      model: message.model,
      createdAt: iso(message.createdAt),
      // meta stores tool traces with approval ids; the account export keeps the conversation only.
    })),
    chatSummaries: summaries.map((summary) => ({
      id: summary.id,
      chatSessionId: summary.chatSessionId,
      summary: summary.summary,
      status: summary.status,
      createdAt: iso(summary.createdAt),
    })),
    memoryFacts: memoryFacts.map((row) => ({
      ...row,
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
      expiresAt: iso(row.expiresAt),
      lastUsedAt: iso(row.lastUsedAt),
    })),
    memoryRevisions: memoryRevisions.map((row) => ({
      ...row,
      createdAt: row.createdAt.toISOString(),
      expiresAt: iso(row.expiresAt),
      deletedAt: iso(row.deletedAt),
    })),
    consents: consents.map((consent) => ({
      consentType: consent.consentType,
      status: consent.status,
      policyVersion: consent.policyVersion,
      source: consent.source,
      grantedAt: iso(consent.grantedAt),
      withdrawnAt: iso(consent.withdrawnAt),
      expiresAt: iso(consent.expiresAt),
    })),
    enquiries: enquiries.map((row) => ({
      ...row,
      createdAt: iso(row.createdAt),
      updatedAt: iso(row.updatedAt),
      messages: (row.messages ?? []).map((message) => ({
        id: message.id,
        authorRole: message.authorRole,
        authorName: message.authorName,
        body: message.body,
        createdAt: iso(message.createdAt),
      })),
    })),
    appointments: appointments.map((row) => ({
      ...row,
      preferredAt: iso(row.preferredAt),
      endsAt: iso(row.endsAt),
      createdAt: iso(row.createdAt),
      updatedAt: iso(row.updatedAt),
    })),
    notifications: notifications.map((row) => ({ ...row, createdAt: iso(row.createdAt), readAt: iso(row.readAt) })),
    creditTransactions: creditTransactions.map((row) => ({ ...row, createdAt: iso(row.createdAt) })),
  };
}

/**
 * Request-only deletion. No user row, chat, memory, or lead is deleted here.
 * The account is suspended to stop sign-in and portal access, and the request is
 * written to the AUDIT SystemLog and to an admin notification for follow-up.
 */
export async function requestAccountDeletion(user: { id: string; email: string }, confirmation: string): Promise<DeleteRequest | null> {
  if (confirmation !== "DELETE MY DATA") return null;
  const userId = await ownerId(user);
  if (!userId) return null;

  const requestedAt = new Date();
  const requestId = `delreq_${userId}_${requestedAt.getTime()}`;
  const note = `PDPA deletion request ${requestId} at ${requestedAt.toISOString()}. Awaiting admin fulfilment from the deletion queue. No production data was deleted by this request.`;

  // SUSPENDED stops sign-in (isSignInBlocked) and every requireActiveUser guard.
  await db.user.update({ where: { id: userId }, data: { status: "SUSPENDED" } });
  await db.session.deleteMany({ where: { userId } }).catch(() => undefined);
  await auditLog({
    source: "api",
    action: "account.deletion_requested",
    message: note,
    meta: { requestId, userId, status: "PENDING_ADMIN_REVIEW", accountStatus: "SUSPENDED" },
  });
  await notifyAdmins(
    `Deletion request ${requestId}`,
    `A member asked us to delete their personal data. The account is suspended. Final removal awaits reviewed admin fulfilment in Admin → Deletion Requests; no data has been deleted yet.`,
  );

  return {
    requestId,
    status: "PENDING_ADMIN_REVIEW",
    accountStatus: "SUSPENDED",
    requestedAt: requestedAt.toISOString(),
    note: "Your account is suspended. Final deletion requires reviewed admin fulfilment; no data has been deleted yet.",
  };
}
