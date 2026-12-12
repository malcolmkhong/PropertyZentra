import type { Metadata } from "next";
import { db } from "@/lib/core/db";
import { getSessionUser } from "@/lib/auth/server/session";
import { APPROVAL_STATUSES, withAssistantNames, withRequesterNames } from "@/lib/approvals/approvals";
import { expireStaleProposals } from "@/lib/ai/assistants/actions";
import { ApprovalsManager } from "./_components/approvals-manager";

export const metadata: Metadata = {
  title: "Approval Center",
  description: "Review AI-drafted listings, articles, data batches and AI assistant requests before they take effect.",
};
export const dynamic = "force-dynamic";

export default async function AdminApprovalsPage() {
  await expireStaleProposals();
  const [pending, statusGroups, me] = await Promise.all([
    db.approval.findMany({ where: { status: "PENDING" }, orderBy: { requestedAt: "desc" }, take: 100 }),
    db.approval.groupBy({ by: ["status"], _count: { _all: true } }),
    getSessionUser(),
  ]);

  const items = withAssistantNames(await withRequesterNames(pending)).map((approval) => ({
    id: approval.id,
    type: approval.type,
    refId: approval.refId,
    title: approval.title,
    summary: approval.summary,
    payload: approval.payload,
    submittedBy: approval.submittedBy,
    requester: approval.requester,
    assistant: approval.assistant,
    chatSessionId: approval.chatSessionId,
    source: approval.source,
    status: approval.status,
    notes: approval.notes,
    outcome: approval.outcome,
    requestedAt: approval.requestedAt.toISOString(),
    resolvedAt: approval.resolvedAt ? approval.resolvedAt.toISOString() : null,
    resolvedBy: approval.resolvedBy,
  }));

  const countsByStatus: Record<string, number> = Object.fromEntries(APPROVAL_STATUSES.map((s) => [s, 0]));
  for (const group of statusGroups) countsByStatus[group.status] = group._count._all;

  return <ApprovalsManager initialItems={items} initialCounts={countsByStatus} currentUserId={me?.id ?? ""} />;
}
