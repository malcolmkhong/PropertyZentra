import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireAdminFresh } from "@/lib/session";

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
    ]);

    const agentCounts: Record<string, number> = { IDLE: 0, RUNNING: 0, PAUSED: 0, ERROR: 0 };
    for (const g of agentGroups) agentCounts[g.status] = g._count._all;

    const monthKeys: { key: string; label: string }[] = [];
    for (let i = 11; i >= 0; i--) {
      const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
      monthKeys.push({
        key: `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`,
        label: d.toLocaleDateString("en-MY", { month: "short" }),
      });
    }
    const created = await db.property.findMany({
      where: { createdAt: { gte: new Date(now.getFullYear(), now.getMonth() - 11, 1) } },
      select: { createdAt: true },
    });
    const perMonth = new Map<string, number>();
    for (const row of created) {
      const key = `${row.createdAt.getFullYear()}-${String(row.createdAt.getMonth() + 1).padStart(2, "0")}`;
      perMonth.set(key, (perMonth.get(key) ?? 0) + 1);
    }
    const chart = monthKeys.map((m) => ({ month: m.key, label: m.label, count: perMonth.get(m.key) ?? 0 }));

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
      },
      chart,
      generatedAt: now.toISOString(),
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to load dashboard data" },
      { status: 500 }
    );
  }
}
