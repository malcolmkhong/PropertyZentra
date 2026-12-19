/**
 * [INPUT]: depends on cached national market statistics and trend chart
 * [OUTPUT]: MarketSnapshotSection and its fallback
 * [POS]: homepage market snapshot; reads the tagged market cache
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */
/** Homepage "Market snapshot" section (server: national stats + trend chart) and its Suspense fallback. */
import Link from "next/link";
import { Activity, ArrowRight, BarChart3, Home, Percent } from "lucide-react";
import { db } from "@/lib/core/db";
import { cachedPublicQuery, PUBLIC_CACHE_TAGS } from "@/lib/core/public-cache";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Section } from "@/components/layout/section";
import { EmptyState } from "@/components/shared/empty-state";
import { StatCard, StatCardSkeleton } from "@/components/shared/stat-card";
import { formatRM, formatPeriod } from "@/lib/core/format";
import { MarketTrendChart } from "../market-trend-chart";
import type { MarketTrendPoint } from "../market-trend-chart";

const getMarketSnapshot = cachedPublicQuery(
  () =>
    db.marketStatistic.findMany({
      where: { scope: "NATIONAL" },
      orderBy: { period: "desc" },
      take: 12,
    }),
  ["public-home-market"],
  { revalidate: 300, tags: [PUBLIC_CACHE_TAGS.market] },
);

export async function MarketSnapshotSection() {
  const stats = await getMarketSnapshot();
  const latest = stats[0];
  const trend: MarketTrendPoint[] = [...stats]
    .reverse()
    .map((s) => ({ period: s.period, value: s.medianPrice }));

  return (
    <Section
      title="Market snapshot"
      description="How the national residential market has moved over the last 12 months."
      action={
        <Button asChild variant="outline" size="sm">
          <Link href="/market-intelligence">
            Open Market Intelligence
            <ArrowRight className="ml-1.5 h-4 w-4" aria-hidden="true" />
          </Link>
        </Button>
      }
    >
      {latest ? (
        <div className="rounded-lg border bg-card p-4 shadow-sm sm:p-6">
          <div className="grid gap-4 sm:grid-cols-3">
            <StatCard
              label="National median price"
              value={formatRM(latest.medianPrice)}
              sub={`As of ${formatPeriod(latest.period)}`}
              icon={Home}
            />
            <StatCard
              label="Monthly transactions"
              value={latest.volume.toLocaleString("en-MY")}
              sub="National volume for the period"
              icon={Activity}
            />
            <StatCard
              label="Median price YoY"
              value={
                latest.yoyChange != null
                  ? `${latest.yoyChange > 0 ? "+" : ""}${latest.yoyChange.toFixed(1)}%`
                  : "—"
              }
              sub="Versus the same month last year"
              icon={Percent}
            />
          </div>
          <div className="mt-6">
            <MarketTrendChart data={trend} />
          </div>
          <p className="mt-3 text-[11px] text-muted-foreground">
            Sample market data — official NAPIC/JPPH figures will replace them when the live source is connected.
          </p>
        </div>
      ) : (
        <EmptyState
          icon={BarChart3}
          title="No market statistics yet"
          description="National market data will appear here once statistics are published."
          action={
            <Button asChild size="sm">
              <Link href="/market-intelligence">Open Market Intelligence</Link>
            </Button>
          }
        />
      )}
    </Section>
  );
}

export function MarketFallback() {
  return (
    <Section title="Market snapshot">
      <div className="rounded-lg border bg-card p-4 shadow-sm sm:p-6">
        <div className="grid gap-4 sm:grid-cols-3">
          <StatCardSkeleton />
          <StatCardSkeleton />
          <StatCardSkeleton />
        </div>
        <Skeleton className="mt-6 h-[260px] w-full rounded-lg" />
      </div>
    </Section>
  );
}
