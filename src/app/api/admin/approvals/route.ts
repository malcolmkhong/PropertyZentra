import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/core/db";
import { requireAdminFresh } from "@/lib/auth/server/session";
import type { Prisma } from "@prisma/client";
import { APPROVAL_STATUSES, APPROVAL_TYPES, QUEUE_APPROVAL_STATUSES, withAssistantNames, withRequesterNames } from "@/lib/approvals/approvals";
import { expireStaleProposals } from "@/lib/ai/assistants/actions";
import { readPagination } from "@/lib/core/pagination";

export const dynamic = "force-dynamic";

// GET /api/admin/approvals?status=&type=&drafts=1&page=&pageSize=
// status: one status, or ALL / empty = every request an admin had to look at (PENDING and decided);
// drafts=1 adds the chat cards nobody submitted (PROPOSED / CANCELLED / EXPIRED) to ALL.
// Items carry `requester` (person / copilot name) and `assistant` (AI actions: the chat assistant).
export async function GET(req: NextRequest) {
  const { error } = await requireAdminFresh();
  if (error) return error;
  try {
    const sp = req.nextUrl.searchParams;
    const { page, pageSize, skip } = readPagination(sp, { defaultPageSize: 20, maxPageSize: 100 });
    const status = sp.get("status") || "";
    const type = sp.get("type") || "";
    const drafts = sp.get("drafts") === "1";

    const where: Prisma.ApprovalWhereInput = {};
    where.status = APPROVAL_STATUSES.includes(status) ? status : { in: drafts ? APPROVAL_STATUSES : QUEUE_APPROVAL_STATUSES };
    if (APPROVAL_TYPES.includes(type)) where.type = type;

    await expireStaleProposals();
    const [items, total, grouped] = await Promise.all([
      db.approval.findMany({
        where,
        orderBy: { requestedAt: "desc" },
        skip,
        take: pageSize,
      }),
      db.approval.count({ where }),
      db.approval.groupBy({ by: ["status"], _count: { _all: true } }),
    ]);

    const counts: Record<string, number> = Object.fromEntries(APPROVAL_STATUSES.map((s) => [s, 0]));
    for (const row of grouped) counts[row.status] = row._count._all;

    return NextResponse.json({ items: withAssistantNames(await withRequesterNames(items)), total, page, pageSize, counts });
  } catch (e) {
    console.error("GET /api/admin/approvals", e);
    return NextResponse.json({ error: "Failed to load approvals" }, { status: 500 });
  }
}
