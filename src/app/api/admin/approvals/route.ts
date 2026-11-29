import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireAdminFresh } from "@/lib/session";
import type { Prisma } from "@prisma/client";

export const dynamic = "force-dynamic";

const STATUSES = ["PENDING", "APPROVED", "REJECTED"];
const TYPES = ["PROPERTY", "PROJECT", "BLOG", "NEWS", "TRANSACTION", "MARKET_DATA"];

// GET /api/admin/approvals?status=&type=&page=&pageSize=
export async function GET(req: NextRequest) {
  const { error } = await requireAdminFresh();
  if (error) return error;
  try {
    const sp = req.nextUrl.searchParams;
    const page = Math.max(1, Number(sp.get("page")) || 1);
    const pageSize = Math.min(100, Math.max(1, Number(sp.get("pageSize")) || 20));
    const status = sp.get("status") || "";
    const type = sp.get("type") || "";

    const where: Prisma.ApprovalWhereInput = {};
    if (STATUSES.includes(status)) where.status = status;
    if (TYPES.includes(type)) where.type = type;

    const [items, total, grouped] = await Promise.all([
      db.approval.findMany({
        where,
        orderBy: { requestedAt: "desc" },
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
      db.approval.count({ where }),
      db.approval.groupBy({ by: ["status"], _count: { _all: true } }),
    ]);

    const counts: Record<string, number> = { PENDING: 0, APPROVED: 0, REJECTED: 0 };
    for (const row of grouped) counts[row.status] = row._count._all;

    return NextResponse.json({ items, total, page, pageSize, counts });
  } catch (e) {
    console.error("GET /api/admin/approvals", e);
    return NextResponse.json({ error: "Failed to load approvals" }, { status: 500 });
  }
}
