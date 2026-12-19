import { Suspense } from "react";
import type { Metadata } from "next";
import type { MarketStatistic } from "@prisma/client";
import { db } from "@/lib/core/db";
import { cachedPublicQuery, PUBLIC_CACHE_TAGS } from "@/lib/core/public-cache";
import { PageHeader } from "@/components/layout/page-header";
import { Section } from "@/components/layout/section";
import { changeVsYearAgo, type MarketData, type StatWithChange } from "./_components/sections/market-types";
import { CardSkeleton, KpiSkeleton } from "./_components/sections/market-skeletons";
import { KpiRow } from "./_components/sections/kpi-row";
import { TrendSection } from "./_components/sections/trend-section";
import { StateSection } from "./_components/sections/state-section";
import { AreaSection } from "./_components/sections/area-section";
import { TypeSection } from "./_components/sections/type-section";
import { TransactionsSection } from "./_components/sections/transactions-section";
import { MethodologySection } from "./_components/sections/methodology-section";

export const metadata: Metadata = {
  title: "Market Intelligence",
  description:
    "NAPIC-derived Malaysian property market analytics: national price trends, state and area comparisons, property type benchmarks and recent subsale transaction records.",
  alternates: { canonical: "/market-intelligence" },
};

// ---------------------------------------------------------------------------
// Data layer
// ---------------------------------------------------------------------------

/**
 * Latest row per scopeValue + its change vs the same month one year earlier.
 * A published `yoyChange` wins; otherwise it is computed, and stays null when that month is missing.
 */
function latestWithChange(rows: MarketStatistic[]): StatWithChange[] {
  const seriesByScope = new Map<string, MarketStatistic[]>();
  for (const row of rows) {
    const series = seriesByScope.get(row.scopeValue);
    if (series) series.push(row);
    else seriesByScope.set(row.scopeValue, [row]);
  }
  const results: StatWithChange[] = [];
  for (const series of seriesByScope.values()) {
    series.sort((a, b) => a.period.localeCompare(b.period));
    const latest = series[series.length - 1];
    results.push({ stat: latest, changeVsYearAgo: latest.yoyChange ?? changeVsYearAgo(latest, series) });
  }
  results.sort((a, b) => b.stat.medianPrice - a.stat.medianPrice);
  return results;
}

const loadMarketData = cachedPublicQuery(async (): Promise<MarketData> => {
  const [national, states, areaStats, typeStats, areas, recentTransactions] = await Promise.all([
    db.marketStatistic.findMany({ where: { scope: "NATIONAL" }, orderBy: { period: "asc" } }),
    db.marketStatistic.findMany({ where: { scope: "STATE" }, orderBy: [{ period: "asc" }, { scopeValue: "asc" }] }),
    db.marketStatistic.findMany({ where: { scope: "AREA" }, orderBy: [{ period: "asc" }, { scopeValue: "asc" }] }),
    db.marketStatistic.findMany({ where: { scope: "TYPE" }, orderBy: [{ period: "asc" }, { scopeValue: "asc" }] }),
    db.area.findMany({ select: { slug: true, name: true, state: true } }),
    db.transaction.findMany({
      orderBy: { date: "desc" },
      take: 15,
      include: { area: { select: { name: true } } },
    }),
  ]);

  const latestByState = latestWithChange(states);
  const latestByArea = latestWithChange(areaStats);
  const latestByType = latestWithChange(typeStats);
  const areaMeta = new Map(areas.map((a) => [a.slug, { name: a.name, state: a.state }]));

  const latestPeriod = national.length ? national[national.length - 1].period : null;
  const tsCandidates: number[] = [];
  if (national.length) tsCandidates.push(national[national.length - 1].updatedAt.getTime());
  for (const s of [...latestByState, ...latestByArea, ...latestByType]) tsCandidates.push(s.stat.updatedAt.getTime());
  const maxTs = tsCandidates.length ? Math.max(...tsCandidates) : null;
  const lastUpdated = maxTs ? new Date(maxTs) : null;

  return {
    national,
    latestByState,
    latestByArea,
    latestByType,
    areaMeta,
    transactions: recentTransactions.map((t) => ({
      id: t.id,
      date: t.date,
      price: t.price,
      psf: t.psf,
      size: t.size,
      propertyType: t.propertyType,
      isSample: t.isSample,
      source: t.source,
      areaName: t.area?.name ?? null,
    })),
    latestPeriod,
    lastUpdated: lastUpdated ? new Date(lastUpdated) : null,
  };
}, ["public-market-intelligence"], { revalidate: 120, tags: [PUBLIC_CACHE_TAGS.market, PUBLIC_CACHE_TAGS.areas, PUBLIC_CACHE_TAGS.content] });

// ---------------------------------------------------------------------------
// Page
// ---------------------------------------------------------------------------

export default function MarketIntelligencePage() {
  const data = loadMarketData();

  return (
    <>
      <PageHeader
        title="Market Intelligence"
        description="Analytics derived from NAPIC-style transaction records: national price trends, state and area comparisons, property type benchmarks and recent subsale transactions across Malaysia."
        crumbs={[{ label: "Market Intelligence" }]}
      />

      <div>
        <Section id="kpi" title="National snapshot">
          <Suspense fallback={<KpiSkeleton />}>
            <KpiRow data={data} />
          </Suspense>
        </Section>

        <Suspense
          fallback={
            <Section id="national-trend" title="National price trend">
              <CardSkeleton h={480} />
            </Section>
          }
        >
          <TrendSection data={data} />
        </Suspense>

        <Suspense
          fallback={
            <Section id="state-comparison" title="State comparison">
              <CardSkeleton h={260} />
            </Section>
          }
        >
          <StateSection data={data} />
        </Suspense>

        <Suspense
          fallback={
            <Section id="area-analytics" title="Area analytics">
              <CardSkeleton h={380} />
            </Section>
          }
        >
          <AreaSection data={data} />
        </Suspense>

        <Suspense
          fallback={
            <Section id="property-types" title="Property type comparison">
              <CardSkeleton h={180} />
            </Section>
          }
        >
          <TypeSection data={data} />
        </Suspense>

        <Suspense
          fallback={
            <Section id="recent-transactions" title="Recent transaction records">
              <CardSkeleton h={360} />
            </Section>
          }
        >
          <TransactionsSection data={data} />
        </Suspense>

        <Suspense
          fallback={
            <Section id="methodology" title="Methodology & sources">
              <CardSkeleton h={220} />
            </Section>
          }
        >
          <MethodologySection data={data} />
        </Suspense>
      </div>
    </>
  );
}
