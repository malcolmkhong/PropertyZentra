import type { Metadata } from "next";
import { Info } from "lucide-react";
import { db } from "@/lib/db";
import { MarketDataManager } from "./_components/market-data-manager";
import type { MarketDataListItem } from "./_components/market-data-manager";

export const metadata: Metadata = {
  title: "Market Data",
  description: "Manage NAPIC-style market statistics per period, scope and scope value.",
};

export default async function AdminMarketDataPage() {
  const pageSize = 20;

  const [rows, total] = await Promise.all([
    db.marketStatistic.findMany({
      orderBy: [{ period: "desc" }, { scope: "asc" }],
      take: pageSize,
    }),
    db.marketStatistic.count(),
  ]);

  const items: MarketDataListItem[] = rows.map((r) => ({
    id: r.id,
    period: r.period,
    scope: r.scope,
    scopeValue: r.scopeValue,
    medianPrice: r.medianPrice,
    medianPsf: r.medianPsf,
    volume: r.volume,
    yoyChange: r.yoyChange,
    source: r.source,
    verified: r.verified,
    updatedAt: r.updatedAt.toISOString(),
  }));

  return (
    <div className="flex flex-col gap-4">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Market Data</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Period statistics (median price, psf, volume) per national, state, area or type scope.
        </p>
      </div>

      <div className="flex items-start gap-2.5 rounded-lg border border-bronze-light bg-bronze-50 p-3 text-sm text-bronze-dark">
        <Info className="mt-0.5 h-4 w-4 shrink-0" />
        <p>
          Each data point is unique by <span className="font-medium">period + scope + scope value</span>. Creating a
          duplicate returns an error unless the request uses upsert mode, which overwrites the existing row instead.
          Use Edit to update a single point.
        </p>
      </div>

      <MarketDataManager initialItems={items} initialTotal={total} />
    </div>
  );
}
