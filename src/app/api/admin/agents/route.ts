import { NextRequest, NextResponse } from "next/server";
import type { Prisma } from "@prisma/client";
import { db } from "@/lib/core/db";
import { requireAdminFresh } from "@/lib/auth/server/session";

export const dynamic = "force-dynamic";

/**
 * GET /api/admin/agents — agent lifecycle management data.
 * Query: ?queue=pending|approved|suspended|rejected|all (default: all)
 */
export async function GET(req: NextRequest) {
  const { error } = await requireAdminFresh();
  if (error) return error;

  try {
    const queue = req.nextUrl.searchParams.get("queue") || "all";

    const where: Prisma.UserWhereInput = {};
    if (queue === "pending") where.agentStatus = "PENDING";
    else if (queue === "approved") where.agentStatus = "APPROVED";
    else if (queue === "suspended") where.agentStatus = "SUSPENDED";
    else if (queue === "rejected") where.agentStatus = "REJECTED";
    else where.role = "AGENT";

    const agents = await db.user.findMany({
      where,
      orderBy: { updatedAt: "desc" },
      take: 100,
      select: {
        id: true,
        name: true,
        email: true,
        phone: true,
        role: true,
        status: true,
        agentStatus: true,
        agency: true,
        license: true,
        bio: true,
        agentAppliedAt: true,
        agentReviewedAt: true,
        agentReviewNote: true,
        createdAt: true,
        _count: { select: { listings: true, inquiriesAsAgent: true, appointmentsAsAgent: true } },
      },
    });

    const counts = {
      PENDING: await db.user.count({ where: { agentStatus: "PENDING" } }),
      APPROVED: await db.user.count({ where: { agentStatus: "APPROVED", role: "AGENT" } }),
      SUSPENDED: await db.user.count({ where: { agentStatus: "SUSPENDED" } }),
      REJECTED: await db.user.count({ where: { agentStatus: "REJECTED" } }),
    };

    return NextResponse.json({ agents, counts });
  } catch (err) {
    console.error("GET /api/admin/agents failed:", err);
    return NextResponse.json({ error: "Failed to load agents." }, { status: 500 });
  }
}
