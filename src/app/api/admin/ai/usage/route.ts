/**
 * [INPUT]: depends on admin session, Prisma AiUsageLog aggregates and ledger meta JSON
 * [OUTPUT]: exports dynamic GET /api/admin/ai/usage with totals, per-provider, per-model and recent ledger rows including egress/error/upstream metadata
 * [POS]: admin usage observability API boundary; shared by Settings and the model dashboard, redacted ledger data only, never raw secrets or URLs
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */
import { NextResponse } from "next/server";
import { db } from "@/lib/core/db";
import { requireAdminFresh } from "@/lib/auth/server/session";
import { parseObj } from "@/lib/core/format";

export const dynamic = "force-dynamic";

// GET /api/admin/ai/usage — aggregate + recent entries from the usage ledger
export async function GET() {
  const { error } = await requireAdminFresh();
  if (error) return error;
  try {
    const [statusGroups, providerGroups, modelGroups, aggregate, pricedRequests, recentRows] = await Promise.all([
      db.aiUsageLog.groupBy({ by: ["status"], _count: { _all: true } }),
      db.aiUsageLog.groupBy({ by: ["providerId", "providerLabel", "status"], _count: { _all: true }, _sum: { totalTokens: true, costUsd: true } }),
      db.aiUsageLog.groupBy({
        by: ["providerId", "providerLabel", "model", "status"],
        _count: { _all: true },
        _sum: { promptTokens: true, completionTokens: true, totalTokens: true, costUsd: true },
      }),
      db.aiUsageLog.aggregate({ _count: { _all: true }, _sum: { promptTokens: true, completionTokens: true, costUsd: true } }),
      db.aiUsageLog.count({ where: { costUsd: { not: null } } }),
      db.aiUsageLog.findMany({ orderBy: { createdAt: "desc" }, take: 12 }),
    ]);

    let creditsSen = 0;
    try {
      const creditRows = await db.$queryRaw<{ sen: bigint | null }[]>`
        SELECT COALESCE(SUM(("meta"::jsonb->>'creditsSen')::numeric), 0)::bigint AS sen
        FROM "AiUsageLog"
        WHERE "meta" IS NOT NULL AND ("meta"::jsonb ? 'creditsSen')
      `;
      creditsSen = Number(creditRows[0]?.sen ?? 0);
    } catch {
      creditsSen = 0;
    }

    const statusCounts = Object.fromEntries(statusGroups.map((g) => [g.status, g._count._all]));
    const totals = {
      requests: aggregate._count._all,
      success: statusCounts.SUCCESS ?? 0,
      cancelled: statusCounts.CANCELLED ?? 0,
      errors: (statusCounts.ERROR ?? 0) + (statusCounts.FAILED ?? 0),
      promptTokens: aggregate._sum.promptTokens ?? 0,
      completionTokens: aggregate._sum.completionTokens ?? 0,
      costUsd: aggregate._sum.costUsd ?? 0,
      pricedRequests,
      creditsSen,
    };

    const byProviderMap = new Map<string, { providerId: string; providerLabel: string; requests: number; totalTokens: number; costUsd: number; errors: number }>();
    for (const g of providerGroups) {
      const entry = byProviderMap.get(g.providerId) ?? { providerId: g.providerId, providerLabel: g.providerLabel, requests: 0, totalTokens: 0, costUsd: 0, errors: 0 };
      entry.requests += g._count._all;
      entry.totalTokens += g._sum.totalTokens ?? 0;
      entry.costUsd += g._sum.costUsd ?? 0;
      if (g.status === "ERROR" || g.status === "FAILED") entry.errors += g._count._all;
      byProviderMap.set(g.providerId, entry);
    }

    const byModelMap = new Map<string, { providerId: string; providerLabel: string; model: string; requests: number; errors: number; promptTokens: number; completionTokens: number; totalTokens: number; costUsd: number }>();
    for (const g of modelGroups) {
      const key = `${g.providerId}\u0000${g.model}`;
      const entry = byModelMap.get(key) ?? {
        providerId: g.providerId,
        providerLabel: g.providerLabel,
        model: g.model,
        requests: 0,
        errors: 0,
        promptTokens: 0,
        completionTokens: 0,
        totalTokens: 0,
        costUsd: 0,
      };
      const promptTokens = g._sum.promptTokens ?? 0;
      const completionTokens = g._sum.completionTokens ?? 0;
      entry.requests += g._count._all;
      entry.promptTokens += promptTokens;
      entry.completionTokens += completionTokens;
      entry.totalTokens += g._sum.totalTokens ?? promptTokens + completionTokens;
      entry.costUsd += g._sum.costUsd ?? 0;
      if (g.status === "ERROR" || g.status === "FAILED") entry.errors += g._count._all;
      byModelMap.set(key, entry);
    }

    const metaOf = (meta: string | null) => parseObj<Record<string, unknown>>(meta, {});
    const stringField = (meta: Record<string, unknown>, key: string): string | null => {
      const value = meta[key];
      return typeof value === "string" && value ? value : null;
    };
    const creditsOf = (meta: Record<string, unknown>) => {
      const sen = meta.creditsSen;
      return typeof sen === "number" ? sen : null;
    };
    const recent = recentRows.map((r) => {
      const meta = metaOf(r.meta);
      return {
        id: r.id, providerId: r.providerId, providerLabel: r.providerLabel, model: r.model, operation: r.operation, status: r.status,
        promptTokens: r.promptTokens, completionTokens: r.completionTokens, totalTokens: r.totalTokens, tokensEstimated: r.tokensEstimated,
        costUsd: r.costUsd, pricingKnown: r.pricingKnown, networkEnabled: r.networkEnabled, durationMs: r.durationMs,
        errorMessage: r.errorMessage, creditsSen: creditsOf(meta),
        gatewayId: stringField(meta, "gatewayId"),
        egressMode: stringField(meta, "egressMode"),
        routeCategory: stringField(meta, "routeCategory"),
        upstreamRequestId: stringField(meta, "upstreamRequestId"),
        errorCategory: stringField(meta, "errorCategory"),
        createdAt: r.createdAt.toISOString(),
      };
    });

    return NextResponse.json({
      totals,
      byProvider: [...byProviderMap.values()].sort((a, b) => b.requests - a.requests),
      byModel: [...byModelMap.values()].sort((a, b) => b.totalTokens - a.totalTokens || b.requests - a.requests),
      recent,
    });
  } catch (e) {
    console.error("GET /api/admin/ai/usage", e);
    return NextResponse.json({ error: "Failed to load usage data" }, { status: 500 });
  }
}
