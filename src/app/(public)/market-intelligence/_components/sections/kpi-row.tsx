/** Market intelligence page: national snapshot KPI cards (async server component over the shared data promise). */
import { BarChart3 } from "lucide-react";
import { StatCard } from "@/components/shared/stat-card";
import { EmptyState } from "@/components/shared/empty-state";
import { formatPsfShort, formatRM, formatPeriod } from "@/lib/core/format";
import { formatChangeVsYearAgo } from "@/components/public/market-change";
import { changeVsYearAgo, sameMonthLastYear, type MarketData } from "./market-types";

export async function KpiRow({ data }: { data: Promise<MarketData> }) {
  const marketData = await data;
  const latest = marketData.national.length ? marketData.national[marketData.national.length - 1] : null;

  if (!latest) {
    return (
      <EmptyState
        icon={BarChart3}
        title="No national statistics yet"
        description="Market statistics will appear here once the NAPIC data pipeline has published its first period."
      />
    );
  }

  const sum12 = marketData.national.slice(-12).reduce((s, r) => s + r.volume, 0);
  const yearAgoPeriod = sameMonthLastYear(latest.period);
  const yearAgo = marketData.national.find((r) => r.period === yearAgoPeriod);
  const diff = yearAgo ? latest.medianPrice - yearAgo.medianPrice : null;
  const changePercent = latest.yoyChange ?? changeVsYearAgo(latest, marketData.national);
  const yoyValue = diff != null ? `${diff >= 0 ? "+" : "-"}${formatRM(Math.abs(diff))}` : formatChangeVsYearAgo(changePercent);

  return (
    <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
      <StatCard
        label="Median transacted price"
        value={formatRM(latest.medianPrice)}
        sub={`National, ${formatPeriod(latest.period)}`}
      />
      <StatCard label="Median psf" value={formatPsfShort(latest.medianPsf)} sub="National residential median" />
      <StatCard
        label="Transaction volume (12m)"
        value={sum12.toLocaleString("en-MY")}
        sub="Sum of latest 12 monthly periods"
      />
      <StatCard
        label="Price change YoY"
        value={yoyValue}
        trend={changePercent}
        sub={`vs ${yearAgo ? formatPeriod(yearAgoPeriod) : "same month last year"}`}
      />
    </div>
  );
}
