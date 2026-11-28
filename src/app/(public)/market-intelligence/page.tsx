import { Suspense } from "react";
import type { Metadata } from "next";
import { BarChart3, CalendarClock, Database, Info, Layers, ScrollText } from "lucide-react";
import type { MarketStatistic } from "@prisma/client";
import { db } from "@/lib/db";
import { PageHeader } from "@/components/layout/page-header";
import { Section } from "@/components/layout/section";
import { StatCard, StatCardSkeleton } from "@/components/shared/stat-card";
import { EmptyState } from "@/components/shared/empty-state";
import { Skeleton } from "@/components/ui/skeleton";
import { Badge } from "@/components/ui/badge";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  PROPERTY_TYPE_LABELS,
  formatDate,
  formatDateTime,
  formatPsfShort,
  formatRM,
  formatSqft,
  labelize,
} from "@/lib/format";
import { NationalTrendChart, StatePsfChart, TopAreasChart } from "./_components/charts";
import AreaTable, { type AreaRow } from "./_components/area-table";
import CsvDownloadButton, { type CsvRow } from "./_components/csv-download";

export const metadata: Metadata = {
  title: "Market Intelligence",
  description:
    "NAPIC-derived Malaysian property market analytics: national price trends, state and area comparisons, property type benchmarks and recent subsale transaction records.",
  alternates: { canonical: "/market-intelligence" },
};

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

function labelPeriod(period: string): string {
  const [y, m] = period.split("-");
  const idx = Number(m) - 1;
  return idx >= 0 && idx < 12 ? `${MONTHS[idx]} ${y}` : period;
}

// ---------------------------------------------------------------------------
// Data layer
// ---------------------------------------------------------------------------

type StatWithChange = { stat: MarketStatistic; change12m: number | null };

type MarketData = {
  national: MarketStatistic[];
  latestByState: StatWithChange[];
  latestByArea: StatWithChange[];
  latestByType: StatWithChange[];
  areaMeta: Map<string, { name: string; state: string }>;
  transactions: {
    id: string;
    date: Date;
    price: number;
    psf: number;
    size: number;
    propertyType: string;
    isSample: boolean;
    source: string;
    areaName: string | null;
  }[];
  latestPeriod: string | null;
  lastUpdated: Date | null;
};

/** Latest row per scopeValue + 12-month change derived from the sample series. */
function latestWithChange(rows: MarketStatistic[]): StatWithChange[] {
  const map = new Map<string, MarketStatistic[]>();
  for (const r of rows) {
    const arr = map.get(r.scopeValue);
    if (arr) arr.push(r);
    else map.set(r.scopeValue, [r]);
  }
  const out: StatWithChange[] = [];
  for (const series of map.values()) {
    series.sort((a, b) => a.period.localeCompare(b.period));
    const last = series[series.length - 1];
    const first = series[0];
    const change =
      series.length >= 2 && first.medianPrice > 0
        ? Math.round(((last.medianPrice - first.medianPrice) / first.medianPrice) * 1000) / 10
        : null;
    out.push({ stat: last, change12m: change });
  }
  out.sort((a, b) => b.stat.medianPrice - a.stat.medianPrice);
  return out;
}

async function loadMarketData(): Promise<MarketData> {
  const [national, states, areaStats, typeStats, areas, tx] = await Promise.all([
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
    transactions: tx.map((t) => ({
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
}

// ---------------------------------------------------------------------------
// Loading fallbacks
// ---------------------------------------------------------------------------

function KpiSkeleton() {
  return (
    <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
      {[0, 1, 2, 3].map((i) => (
        <StatCardSkeleton key={i} />
      ))}
    </div>
  );
}

function CardSkeleton({ h = 320 }: { h?: number }) {
  return (
    <div className="rounded-lg border bg-card p-6 shadow-sm">
      <Skeleton className="animate-pulse" style={{ height: h }} />
    </div>
  );
}

// ---------------------------------------------------------------------------
// Sections (async server components streaming over the shared data promise)
// ---------------------------------------------------------------------------

async function KpiRow({ data }: { data: Promise<MarketData> }) {
  const d = await data;
  const latest = d.national.length ? d.national[d.national.length - 1] : null;

  if (!latest) {
    return (
      <EmptyState
        icon={BarChart3}
        title="No national statistics yet"
        description="Market statistics will appear here once the NAPIC data pipeline has published its first period."
      />
    );
  }

  const sum12 = d.national.slice(-12).reduce((s, r) => s + r.volume, 0);
  const yearAgoPeriod = `${Number(latest.period.slice(0, 4)) - 1}${latest.period.slice(4)}`;
  const yearAgo = d.national.find((r) => r.period === yearAgoPeriod);
  const diff = yearAgo ? latest.medianPrice - yearAgo.medianPrice : null;
  const yoyValue =
    diff != null
      ? `${diff >= 0 ? "+" : "-"}${formatRM(Math.abs(diff))}`
      : latest.yoyChange != null
        ? `${latest.yoyChange >= 0 ? "+" : ""}${latest.yoyChange.toFixed(1)}%`
        : "—";

  return (
    <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
      <StatCard
        label="Median transacted price"
        value={formatRM(latest.medianPrice)}
        sub={`National, ${labelPeriod(latest.period)}`}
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
        trend={latest.yoyChange ?? null}
        sub={`vs ${yearAgo ? labelPeriod(yearAgoPeriod) : "same month last year"}`}
      />
    </div>
  );
}

async function TrendSection({ data }: { data: Promise<MarketData> }) {
  const d = await data;
  if (!d.national.length) return null;
  const points = d.national.slice(-24).map((r) => ({
    period: r.period,
    price: r.medianPrice,
    psf: r.medianPsf,
    volume: r.volume,
  }));
  return (
    <Section
      id="national-trend"
      title="National price trend"
      description="Median transacted price and monthly transaction volume across the last 24 monthly reporting periods for the national residential market."
    >
      <div className="rounded-lg border bg-card p-4 shadow-sm sm:p-6">
        <NationalTrendChart data={points} />
      </div>
    </Section>
  );
}

async function StateSection({ data }: { data: Promise<MarketData> }) {
  const d = await data;
  if (!d.latestByState.length) {
    return (
      <Section id="state-comparison" title="State comparison">
        <EmptyState
          icon={Layers}
          title="No state statistics yet"
          description="State-level statistics will appear once the pipeline has published them."
        />
      </Section>
    );
  }

  return (
    <Section
      id="state-comparison"
      title="State comparison"
      description="Latest reported period per state. YoY change is derived from the latest vs earliest month in the 12-month sample series."
    >
      <div className="grid gap-4 lg:grid-cols-3">
        <div className="overflow-hidden rounded-lg border bg-card shadow-sm lg:col-span-2">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>State</TableHead>
                <TableHead className="text-right">Median price</TableHead>
                <TableHead className="text-right">Median psf</TableHead>
                <TableHead className="text-right">Volume (latest month)</TableHead>
                <TableHead className="text-right">YoY change</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {d.latestByState.map(({ stat, change12m }) => {
                const yoy = stat.yoyChange ?? change12m;
                return (
                  <TableRow key={stat.id}>
                    <TableCell className="font-medium">{stat.scopeValue}</TableCell>
                    <TableCell className="text-right tabular-nums">{formatRM(stat.medianPrice)}</TableCell>
                    <TableCell className="text-right tabular-nums">{formatPsfShort(stat.medianPsf)}</TableCell>
                    <TableCell className="text-right tabular-nums">{stat.volume.toLocaleString("en-MY")}</TableCell>
                    <TableCell
                      className={`text-right tabular-nums ${yoy == null ? "text-muted-foreground" : yoy >= 0 ? "text-emerald-700" : "text-destructive"}`}
                    >
                      {yoy == null ? "—" : `${yoy >= 0 ? "+" : ""}${yoy.toFixed(1)}%`}
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </div>
        <div className="rounded-lg border bg-card p-4 shadow-sm sm:p-6">
          <p className="mb-4 text-sm font-medium">Median psf by state</p>
          <StatePsfChart data={d.latestByState.map(({ stat }) => ({ state: stat.scopeValue, psf: stat.medianPsf }))} />
        </div>
      </div>
    </Section>
  );
}

async function AreaSection({ data }: { data: Promise<MarketData> }) {
  const d = await data;
  const rows: AreaRow[] = d.latestByArea
    .filter(({ stat }) => d.areaMeta.has(stat.scopeValue))
    .map(({ stat, change12m }) => {
      const meta = d.areaMeta.get(stat.scopeValue)!;
      return {
        slug: stat.scopeValue,
        name: meta.name,
        state: meta.state,
        price: stat.medianPrice,
        psf: stat.medianPsf,
        volume: stat.volume,
        yoy: stat.yoyChange ?? change12m,
      };
    });

  if (!rows.length) {
    return (
      <Section id="area-analytics" title="Area analytics">
        <EmptyState
          icon={Layers}
          title="No area statistics yet"
          description="Area-level analytics will appear once the pipeline has published them."
        />
      </Section>
    );
  }

  const top10 = [...rows].sort((a, b) => b.psf - a.psf).slice(0, 10);

  return (
    <Section
      id="area-analytics"
      title="Area analytics"
      description="Latest reported period per area. Sort the table by psf, price, YoY or volume to find outliers and value pockets."
    >
      <div className="grid gap-4 xl:grid-cols-3">
        <div className="rounded-lg border bg-card p-4 shadow-sm xl:col-span-2 sm:p-6">
          <AreaTable rows={rows} />
        </div>
        <div className="rounded-lg border bg-card p-4 shadow-sm sm:p-6">
          <p className="mb-4 text-sm font-medium">Top 10 areas by median psf</p>
          <TopAreasChart data={top10.map((r) => ({ name: r.name, psf: r.psf }))} />
        </div>
      </div>
    </Section>
  );
}

async function TypeSection({ data }: { data: Promise<MarketData> }) {
  const d = await data;
  if (!d.latestByType.length) {
    return (
      <Section id="property-types" title="Property type comparison">
        <EmptyState
          icon={Layers}
          title="No property type statistics yet"
          description="Type-level benchmarks will appear once the pipeline has published them."
        />
      </Section>
    );
  }

  return (
    <Section
      id="property-types"
      title="Property type comparison"
      description="Latest reported period per residential property type. YoY change is derived from the latest vs earliest month in the 12-month sample series."
    >
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
        {d.latestByType.map(({ stat, change12m }) => {
          const yoy = stat.yoyChange ?? change12m;
          return (
            <div key={stat.id} className="rounded-lg border bg-card p-4 shadow-sm">
              <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                {PROPERTY_TYPE_LABELS[stat.scopeValue] ?? labelize(stat.scopeValue)}
              </p>
              <p className="mt-2 font-serif text-xl font-semibold tracking-tight">{formatRM(stat.medianPrice)}</p>
              <p className="mt-1 text-sm text-muted-foreground">{formatPsfShort(stat.medianPsf)}</p>
              <div className="mt-3 flex items-center justify-between text-xs">
                <span className="text-muted-foreground">
                  Vol {stat.volume.toLocaleString("en-MY")}/mo
                </span>
                {yoy != null && (
                  <span className={yoy >= 0 ? "font-medium text-emerald-700" : "font-medium text-destructive"}>
                    {yoy >= 0 ? "+" : ""}
                    {yoy.toFixed(1)}% YoY
                  </span>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </Section>
  );
}

async function TransactionsSection({ data }: { data: Promise<MarketData> }) {
  const d = await data;
  if (!d.transactions.length) {
    return (
      <Section id="recent-transactions" title="Recent transaction records">
        <EmptyState
          icon={ScrollText}
          title="No transaction records yet"
          description="Recent subsale transaction records will appear here once the pipeline has ingested them."
        />
      </Section>
    );
  }

  const csvRows: CsvRow[] = d.transactions.map((t) => ({
    date: t.date.toISOString().slice(0, 10),
    area: t.areaName ?? "-",
    type: PROPERTY_TYPE_LABELS[t.propertyType] ?? labelize(t.propertyType),
    size: t.size,
    psf: t.psf,
    price: t.price,
    source: t.isSample ? "NAPIC (sample)" : t.source,
  }));

  return (
    <Section
      id="recent-transactions"
      title="Recent transaction records"
      description="The 15 most recent subsale transaction records in the database."
      action={<CsvDownloadButton rows={csvRows} />}
    >
      <div className="max-h-96 overflow-x-auto rounded-lg border bg-card shadow-sm">
        <Table>
          <TableHeader className="sticky top-0 z-10 bg-muted">
            <TableRow className="hover:bg-muted">
              <TableHead>Date</TableHead>
              <TableHead>Area</TableHead>
              <TableHead>Type</TableHead>
              <TableHead className="text-right">Size</TableHead>
              <TableHead className="text-right">PSF</TableHead>
              <TableHead className="text-right">Price</TableHead>
              <TableHead>Record</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {d.transactions.map((t) => (
              <TableRow key={t.id}>
                <TableCell className="whitespace-nowrap">{formatDate(t.date)}</TableCell>
                <TableCell>{t.areaName ?? "—"}</TableCell>
                <TableCell>{PROPERTY_TYPE_LABELS[t.propertyType] ?? labelize(t.propertyType)}</TableCell>
                <TableCell className="text-right tabular-nums">{formatSqft(t.size)}</TableCell>
                <TableCell className="text-right tabular-nums">{formatPsfShort(t.psf)}</TableCell>
                <TableCell className="text-right font-medium tabular-nums">{formatRM(t.price)}</TableCell>
                <TableCell>
                  {t.isSample ? (
                    <Badge variant="outline" className="text-xs">
                      Sample
                    </Badge>
                  ) : (
                    <Badge variant="outline" className="text-xs">
                      {t.source}
                    </Badge>
                  )}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
    </Section>
  );
}

async function MethodologySection({ data }: { data: Promise<MarketData> }) {
  const d = await data;
  const natCount = d.national.length;
  const stateCount = d.latestByState.length;
  const areaCount = d.latestByArea.length;
  const typeCount = d.latestByType.length;

  return (
    <Section id="methodology" title="Methodology & sources">
      <div className="space-y-4 rounded-lg border bg-card p-4 shadow-sm sm:p-6">
          <dl className="grid gap-4 sm:grid-cols-3">
            <div className="flex gap-3">
              <Database className="mt-0.5 h-4 w-4 shrink-0 text-bronze" />
              <div>
                <dt className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Data source</dt>
                <dd className="mt-1 text-sm">
                  NAPIC (sample) — market statistics and transaction records are sample data for demonstration.
                </dd>
              </div>
            </div>
            <div className="flex gap-3">
              <CalendarClock className="mt-0.5 h-4 w-4 shrink-0 text-bronze" />
              <div>
                <dt className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Reporting period</dt>
                <dd className="mt-1 text-sm">
                  {d.latestPeriod ? `${labelPeriod(d.latestPeriod)} (${d.latestPeriod})` : "No periods published yet"}
                </dd>
              </div>
            </div>
            <div className="flex gap-3">
              <Info className="mt-0.5 h-4 w-4 shrink-0 text-bronze" />
              <div>
                <dt className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Data timestamps</dt>
                <dd className="mt-1 text-sm">{d.lastUpdated ? formatDateTime(d.lastUpdated) : "—"}</dd>
              </div>
            </div>
          </dl>

          <div className="border-t pt-4">
            <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Coverage</p>
            <ul className="mt-2 space-y-1 text-sm text-muted-foreground">
              <li>{natCount} monthly national periods; {stateCount} states, {areaCount} areas and {typeCount} property types tracked monthly.</li>
              <li>Median price and psf are period medians across the sample series; transaction volume counts records per period.</li>
              <li>YoY figures for state, area and type rows are computed as the latest vs earliest month in the available 12-month sample series.</li>
              <li>KPI transaction volume is the sum of the latest 12 national monthly periods, not an official annual NAPIC total.</li>
            </ul>
          </div>

          <p className="rounded-lg bg-bronze-50 p-3 text-sm text-charcoal">
            Sample market data for demonstration — connect NAPIC/JPPH sources in Admin for live data. Figures are
            indicative only and should be verified against official NAPIC/JPPH records before any purchase decision.
          </p>
      </div>
    </Section>
  );
}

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
