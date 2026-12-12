import { NextResponse } from "next/server";
import { db } from "@/lib/core/db";
import { requireAdminFresh } from "@/lib/auth/server/session";
import { errorMessage } from "@/lib/core/api-client";
import { aiChatLeadCounts } from "@/lib/services/leads";
import { getListingsPerMonth } from "@/app/(admin)/admin/_components/listings-trend";

/** GET /api/admin/dashboard — aggregate KPIs for the admin dashboard (refresh endpoint). */
export async function GET() {
  const { error } = await requireAdminFresh();
  if (error) return error;

  try {
    const now = new Date();

    const [
      activeListings,
      totalListings,
      totalProjects,
      areasCovered,
      txCount,
      sampleTxCount,
      marketDataPoints,
      pendingApprovals,
      blogPublished,
      newsPublished,
      workflowsActive,
      nextRunRow,
      agentGroups,
      { leadsFromAiChat, dealsFromAiChat },
    ] = await Promise.all([
      db.property.count({ where: { status: "ACTIVE" } }),
      db.property.count(),
      db.project.count(),
      db.area.count(),
      db.transaction.count(),
      db.transaction.count({ where: { isSample: true } }),
      db.marketStatistic.count(),
      db.approval.count({ where: { status: "PENDING" } }),
      db.blogPost.count({ where: { status: "PUBLISHED" } }),
      db.newsArticle.count({ where: { status: "PUBLISHED" } }),
      db.workflow.count({ where: { status: "ACTIVE" } }),
      db.workflow.findFirst({
        where: { status: "ACTIVE", trigger: "SCHEDULE", nextRunAt: { not: null } },
        orderBy: { nextRunAt: "asc" },
        select: { nextRunAt: true },
      }),
      db.aiAgent.groupBy({ by: ["status"], _count: { _all: true } }),
      aiChatLeadCounts(),
    ]);

    const agentCounts: Record<string, number> = { IDLE: 0, RUNNING: 0, PAUSED: 0, ERROR: 0 };
    for (const g of agentGroups) agentCounts[g.status] = g._count._all;

    const chart = await getListingsPerMonth(now);

    return NextResponse.json({
      kpis: {
        activeListings,
        totalListings,
        totalProjects,
        areasCovered,
        transactions: txCount,
        sampleTransactions: sampleTxCount,
        marketDataPoints,
        pendingApprovals,
        blogPublished,
        newsPublished,
      },
      ai: {
        workflowsActive,
        nextScheduledRun: nextRunRow?.nextRunAt ?? null,
        agents: agentCounts,
        // leads created from enquiries / viewing requests sent through the AI chat, and those marked "Deal closed"
        leadsFromAiChat,
        dealsFromAiChat,
      },
      chart,
      generatedAt: now.toISOString(),
    });
  } catch (err) {
    return NextResponse.json(
      { error: errorMessage(err, "Failed to load dashboard data") },
      { status: 500 }
    );
  }
}
