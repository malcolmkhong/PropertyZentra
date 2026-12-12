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
    const rows = await db.aiUsageLog.findMany({ orderBy: { createdAt: "desc" }, take: 300 });
    // credits charged for a chat reply are written on its completions' rows (meta.creditsSen)
    const creditsOf = (meta: string | null) => {
      const sen = parseObj<{ creditsSen?: unknown }>(meta, {}).creditsSen;
      return typeof sen === "number" ? sen : null;
    };

    const totals = rows.reduce(
      (acc, r) => {
        acc.requests += 1;
        // a call the user stopped (CANCELLED) is neither a success nor an error (NEW7)
        if (r.status === "SUCCESS") acc.success += 1;
        else if (r.status === "CANCELLED") acc.cancelled += 1;
        else acc.errors += 1;
        acc.promptTokens += r.promptTokens ?? 0;
        acc.completionTokens += r.completionTokens ?? 0;
        if (r.costUsd !== null) {
          acc.pricedRequests += 1;
          acc.costUsd += r.costUsd;
        }
        acc.creditsSen += creditsOf(r.meta) ?? 0;
        return acc;
      },
      { requests: 0, success: 0, errors: 0, cancelled: 0, promptTokens: 0, completionTokens: 0, costUsd: 0, pricedRequests: 0, creditsSen: 0 },
    );

    const byProviderMap = new Map<string, { providerId: string; providerLabel: string; requests: number; totalTokens: number; costUsd: number; errors: number }>();
    for (const r of rows) {
      const entry = byProviderMap.get(r.providerId) ?? { providerId: r.providerId, providerLabel: r.providerLabel, requests: 0, totalTokens: 0, costUsd: 0, errors: 0 };
      entry.requests += 1;
      entry.totalTokens += r.totalTokens ?? 0;
      if (r.costUsd !== null) entry.costUsd += r.costUsd;
      if (r.status === "ERROR") entry.errors += 1;
      byProviderMap.set(r.providerId, entry);
    }

    const recent = rows.slice(0, 12).map((r) => ({
      id: r.id,
      providerId: r.providerId,
      providerLabel: r.providerLabel,
      model: r.model,
      operation: r.operation,
      status: r.status,
      promptTokens: r.promptTokens,
      completionTokens: r.completionTokens,
      totalTokens: r.totalTokens,
      tokensEstimated: r.tokensEstimated,
      costUsd: r.costUsd,
      pricingKnown: r.pricingKnown,
      networkEnabled: r.networkEnabled,
      durationMs: r.durationMs,
      errorMessage: r.errorMessage,
      creditsSen: creditsOf(r.meta),
      createdAt: r.createdAt.toISOString(),
    }));

    return NextResponse.json({
      totals,
      byProvider: [...byProviderMap.values()].sort((a, b) => b.requests - a.requests),
      recent,
    });
  } catch (e) {
    console.error("GET /api/admin/ai/usage", e);
    return NextResponse.json({ error: "Failed to load usage data" }, { status: 500 });
  }
}
