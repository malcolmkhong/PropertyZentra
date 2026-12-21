/**
 * [INPUT]: depends on Prisma user/member/shared tables, SystemLog request records, and R2 object deletion
 * [OUTPUT]: exports listDeletionRequests() and fulfilAccountDeletion() for the admin deletion queue
 * [POS]: reviewed PDPA fulfilment boundary; purges member-owned rows, anonymises shared records, removes auth rows, then deletes User last
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */
import { db } from "@/lib/core/db";
import { deleteR2Object } from "@/lib/storage/r2";

const REQUEST_ACTION = "account.deletion_requested";
const FULFILLED_ACTION = "account.deletion_fulfilled";
const PLACEHOLDER_MEMBER = "deleted-member";
const PLACEHOLDER_AGENT = "deleted-agent";

type JsonMeta = Record<string, unknown>;

function parseMeta(raw: string | null | undefined): JsonMeta {
  if (!raw) return {};
  try {
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed as JsonMeta : {};
  } catch {
    return {};
  }
}

export type DeletionRequestRecord = {
  requestId: string;
  userId: string;
  accountEmail: string | null;
  accountName: string | null;
  accountStatus: string | null;
  status: "PENDING_ADMIN_REVIEW" | "FULFILLED";
  requestedAt: string;
  fulfilledAt: string | null;
  fulfilledBy: string | null;
  reason: string | null;
};

export type DeletionFulfilmentSummary = {
  requestId: string;
  userId: string;
  archivesRemoved: number;
  archiveCleanupFailures: number;
  counts: Record<string, number>;
};

export async function listDeletionRequests(): Promise<DeletionRequestRecord[]> {
  const [requestLogs, fulfilledLogs] = await Promise.all([
    db.systemLog.findMany({ where: { action: REQUEST_ACTION }, orderBy: { createdAt: "desc" }, take: 500 }),
    db.systemLog.findMany({ where: { action: FULFILLED_ACTION }, orderBy: { createdAt: "desc" }, take: 500 }),
  ]);
  const fulfilledByRequest = new Map<string, { log: typeof fulfilledLogs[number]; meta: JsonMeta }>();
  for (const log of fulfilledLogs) {
    const meta = parseMeta(log.meta);
    const requestId = String(meta.requestId ?? "");
    if (requestId && !fulfilledByRequest.has(requestId)) fulfilledByRequest.set(requestId, { log, meta });
  }
  const requests: Array<{ log: typeof requestLogs[number]; meta: JsonMeta; requestId: string; userId: string }> = [];
  const seen = new Set<string>();
  for (const log of requestLogs) {
    const meta = parseMeta(log.meta);
    const requestId = String(meta.requestId ?? log.id);
    if (seen.has(requestId)) continue;
    seen.add(requestId);
    requests.push({ log, meta, requestId, userId: String(meta.userId ?? "") });
  }
  const userIds = [...new Set(requests.map((item) => item.userId).filter(Boolean))];
  const users = userIds.length > 0
    ? await db.user.findMany({ where: { id: { in: userIds } }, select: { id: true, email: true, name: true, status: true } })
    : [];
  const userMap = new Map(users.map((user) => [user.id, user]));
  return requests.map(({ log, meta, requestId, userId }) => {
    const fulfilled = fulfilledByRequest.get(requestId);
    const user = userMap.get(userId);
    return {
      requestId,
      userId,
      accountEmail: user?.email ?? null,
      accountName: user?.name ?? null,
      accountStatus: user?.status ?? null,
      status: fulfilled ? "FULFILLED" : "PENDING_ADMIN_REVIEW",
      requestedAt: log.createdAt.toISOString(),
      fulfilledAt: fulfilled?.log.createdAt.toISOString() ?? null,
      fulfilledBy: fulfilled ? String(fulfilled.meta.adminId ?? "") || null : null,
      reason: fulfilled ? String(fulfilled.meta.reason ?? "") || null : null,
    };
  });
}

export async function fulfilAccountDeletion(input: {
  requestId: string;
  adminId: string;
  adminName?: string | null;
  reason: string;
}): Promise<{ ok: true; summary: DeletionFulfilmentSummary } | { ok: false; error: string }> {
  const requestId = input.requestId.trim();
  const reason = input.reason.trim();
  if (!requestId) return { ok: false, error: "Deletion request id is required" };
  if (reason.length < 4) return { ok: false, error: "A fulfilment reason is required" };

  const matching = await db.systemLog.findMany({
    where: { action: REQUEST_ACTION, meta: { contains: requestId } },
    orderBy: { createdAt: "desc" },
    take: 25,
  });
  const requestLog = matching.find((log) => String(parseMeta(log.meta).requestId ?? "") === requestId);
  if (!requestLog) return { ok: false, error: "Deletion request not found" };
  const already = await db.systemLog.findFirst({
    where: { action: FULFILLED_ACTION, meta: { contains: requestId } },
    select: { id: true },
  });
  if (already) return { ok: false, error: "Deletion request is already fulfilled" };

  const requestMeta = parseMeta(requestLog.meta);
  const userId = String(requestMeta.userId ?? "");
  if (!userId) return { ok: false, error: "Deletion request has no account id" };
  const target = await db.user.findUnique({
    where: { id: userId },
    select: { id: true, email: true, name: true, role: true, status: true },
  });
  if (!target) return { ok: false, error: "Account not found or already removed" };
  if (target.role === "ADMIN" || target.id === input.adminId) {
    return { ok: false, error: "Admin accounts cannot be fulfilled from the member deletion queue" };
  }

  let archives: Array<{ id: string; objectKey: string }> = [];
  try {
    archives = await db.chatArchive.findMany({ where: { tenantId: userId }, select: { id: true, objectKey: true } });
  } catch {
    archives = [];
  }

  const counts = await db.$transaction(async (tx) => {
    const result: Record<string, number> = {};
    const sessions = await tx.chatSession.findMany({ where: { userId }, select: { id: true } });
    const sessionIds = sessions.map((session) => session.id);
    const quotaRows = await tx.aiQuotaUsage.findMany({ where: { userId }, select: { id: true } });
    const quotaIds = quotaRows.map((row) => row.id);
    result.aiQuotaReservation = quotaIds.length > 0
      ? (await tx.aiQuotaReservation.deleteMany({ where: { usageId: { in: quotaIds } } })).count
      : 0;
    result.aiQuotaUsage = (await tx.aiQuotaUsage.deleteMany({ where: { userId } })).count;

    if (sessionIds.length > 0) {
      result.aiChatSummary = (await tx.aiChatSummary.deleteMany({ where: { chatSessionId: { in: sessionIds } } })).count;
      result.approval = (await tx.approval.deleteMany({ where: { chatSessionId: { in: sessionIds } } })).count;
    } else {
      result.aiChatSummary = 0;
      result.approval = 0;
    }

    result.aiUsageLogAnonymized = (await tx.aiUsageLog.updateMany({
      where: { userId },
      data: { userId: null, chatSessionId: null },
    })).count;

    const memoryEventOr: Array<Record<string, unknown>> = [{ scopeId: userId }, { actorId: userId }];
    if (sessionIds.length > 0) memoryEventOr.push({ chatSessionId: { in: sessionIds } });
    result.aiMemoryEvent = (await tx.aiMemoryEvent.deleteMany({ where: { OR: memoryEventOr as never } })).count;
    result.aiMemory = (await tx.aiMemory.deleteMany({ where: { scopeId: userId } })).count;
    result.aiDataConsent = (await tx.aiDataConsent.deleteMany({ where: { userId } })).count;
    result.chatArchive = (await tx.chatArchive.deleteMany({ where: { tenantId: userId } })).count;

    // Shared records keep their shape; the member's identity becomes a placeholder.
    result.propertyAnonymized = (await tx.property.updateMany({
      where: { agentId: userId },
      data: { agentId: null, agentName: PLACEHOLDER_AGENT, agentPhone: null, agentWhatsapp: null, agentEmail: null, agency: null },
    })).count;
    result.inquiryMemberAnonymized = (await tx.inquiry.updateMany({
      where: { userId },
      data: { userId: null, name: PLACEHOLDER_MEMBER, email: PLACEHOLDER_MEMBER, phone: null },
    })).count;
    result.inquiryAgentUnlinked = (await tx.inquiry.updateMany({
      where: { agentId: userId },
      data: { agentId: null },
    })).count;
    result.inquiryMessageAgentAnonymized = (await tx.inquiryMessage.updateMany({
      where: { authorId: userId, authorRole: "AGENT" },
      data: { authorId: null, authorName: PLACEHOLDER_AGENT },
    })).count;
    result.inquiryMessageAnonymized = (await tx.inquiryMessage.updateMany({
      where: { authorId: userId },
      data: { authorId: null, authorName: PLACEHOLDER_MEMBER },
    })).count;

    result.appointmentDeleted = (await tx.appointment.deleteMany({ where: { userId } })).count;
    result.appointmentAgentUnlinked = (await tx.appointment.updateMany({
      where: { agentId: userId },
      data: { agentId: null, responseNote: null, proposedBy: null, reason: null },
    })).count;
    result.appointmentHold = (await tx.appointmentHold.deleteMany({
      where: { OR: [{ userId }, { agentId: userId }] },
    })).count;
    result.lead = (await tx.lead.deleteMany({ where: { agentId: userId } })).count;

    result.savedProperty = (await tx.savedProperty.deleteMany({ where: { userId } })).count;
    result.savedArea = (await tx.savedArea.deleteMany({ where: { userId } })).count;
    result.savedSearch = (await tx.savedSearch.deleteMany({ where: { userId } })).count;
    result.priceAlert = (await tx.priceAlert.deleteMany({ where: { userId } })).count;
    result.notification = (await tx.notification.deleteMany({ where: { userId } })).count;
    result.creditTransaction = (await tx.creditTransaction.deleteMany({ where: { userId } })).count;
    result.paymentOrder = (await tx.paymentOrder.deleteMany({ where: { userId } })).count;
    result.apiKey = (await tx.apiKey.deleteMany({ where: { ownerId: userId } })).count;
    result.apiSubscription = (await tx.apiSubscription.deleteMany({ where: { ownerId: userId } })).count;
    result.chatSession = (await tx.chatSession.deleteMany({ where: { userId } })).count;

    result.session = (await tx.session.deleteMany({ where: { userId } })).count;
    result.account = (await tx.account.deleteMany({ where: { userId } })).count;
    try {
      result.verification = (await tx.verification.deleteMany({ where: { identifier: target.email } })).count;
    } catch {
      result.verification = 0;
    }
    await tx.user.delete({ where: { id: userId } });

    await tx.systemLog.create({
      data: {
        level: "AUDIT",
        source: "admin",
        action: FULFILLED_ACTION,
        message: `PDPA deletion request ${requestId} fulfilled by ${input.adminName || input.adminId}: member data purged and shared records anonymised.`,
        meta: JSON.stringify({
          requestId,
          userId,
          adminId: input.adminId,
          by: input.adminName ?? null,
          reason,
          summary: result,
        }),
      },
    });
    return result;
  }, { maxWait: 10_000, timeout: 30_000 });

  let archiveCleanupFailures = 0;
  for (const archive of archives) {
    try {
      await deleteR2Object(archive.objectKey);
    } catch {
      archiveCleanupFailures += 1;
    }
  }
  if (archiveCleanupFailures > 0) {
    await db.systemLog.create({
      data: {
        level: "WARN",
        source: "admin",
        action: "account.deletion_archive_cleanup_failed",
        message: `${archiveCleanupFailures} archived chat object(s) for request ${requestId} could not be deleted from storage.`,
        meta: JSON.stringify({ requestId, userId, failures: archiveCleanupFailures, adminId: input.adminId }),
      },
    }).catch(() => undefined);
  }

  return {
    ok: true,
    summary: {
      requestId,
      userId,
      archivesRemoved: archives.length - archiveCleanupFailures,
      archiveCleanupFailures,
      counts,
    },
  };
}
