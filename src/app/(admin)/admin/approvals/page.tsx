import type { Metadata } from "next";
import { db } from "@/lib/db";
import { ApprovalsManager } from "./_components/approvals-manager";

export const metadata: Metadata = {
  title: "Approval Center",
  description: "Review AI-drafted listings, articles and data batches before they go live.",
};
export const dynamic = "force-dynamic";

export default async function AdminApprovalsPage() {
  const [pending, counts] = await Promise.all([
    db.approval.findMany({ where: { status: "PENDING" }, orderBy: { requestedAt: "desc" }, take: 100 }),
    db.approval.groupBy({ by: ["status"], _count: { _all: true } }),
  ]);

  const items = pending.map((a) => ({
    id: a.id,
    type: a.type,
    refId: a.refId,
    title: a.title,
    summary: a.summary,
    payload: a.payload,
    submittedBy: a.submittedBy,
    source: a.source,
    status: a.status,
    notes: a.notes,
    requestedAt: a.requestedAt.toISOString(),
    resolvedAt: a.resolvedAt ? a.resolvedAt.toISOString() : null,
    resolvedBy: a.resolvedBy,
  }));

  const countsByStatus: Record<string, number> = { PENDING: 0, APPROVED: 0, REJECTED: 0 };
  for (const row of counts) countsByStatus[row.status] = row._count._all;

  return <ApprovalsManager initialItems={items} initialCounts={countsByStatus} />;
}
