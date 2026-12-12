/** Market intelligence page: area analytics section (sortable area table + top 10 areas by psf chart). */
import { Layers } from "lucide-react";
import { Section } from "@/components/layout/section";
import { EmptyState } from "@/components/shared/empty-state";
import { TopAreasChart } from "../charts";
import AreaTable from "@/components/public/area-table";
import type { MarketData } from "./market-types";

export async function AreaSection({ data }: { data: Promise<MarketData> }) {
  const marketData = await data;
  const rows = marketData.latestByArea
    .filter(({ stat }) => marketData.areaMeta.has(stat.scopeValue))
    .map(({ stat, changeVsYearAgo }) => {
      const meta = marketData.areaMeta.get(stat.scopeValue)!;
      return {
        slug: stat.scopeValue,
        name: meta.name,
        state: meta.state,
        price: stat.medianPrice,
        psf: stat.medianPsf,
        volume: stat.volume,
        yoy: changeVsYearAgo,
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
      description="Latest reported period per area. Sort the table by psf, price, volume or change vs the same month last year to find outliers and value pockets."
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
