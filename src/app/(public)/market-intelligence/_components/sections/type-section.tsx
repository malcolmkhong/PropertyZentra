/** Market intelligence page: property type comparison cards section. */
import { Layers } from "lucide-react";
import { Section } from "@/components/layout/section";
import { EmptyState } from "@/components/shared/empty-state";
import { PROPERTY_TYPE_LABELS, formatPsfShort, formatRM, labelize } from "@/lib/core/format";
import { CHANGE_VS_YEAR_AGO_NOTE, formatChangeVsYearAgo } from "@/components/public/market-change";
import type { MarketData } from "./market-types";

export async function TypeSection({ data }: { data: Promise<MarketData> }) {
  const marketData = await data;
  if (!marketData.latestByType.length) {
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
      description={`Latest reported period per residential property type. ${CHANGE_VS_YEAR_AGO_NOTE}`}
    >
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
        {marketData.latestByType.map(({ stat, changeVsYearAgo: yoy }) => {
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
                <span
                  className={
                    yoy == null ? "text-muted-foreground" : yoy >= 0 ? "font-medium text-emerald-700" : "font-medium text-destructive"
                  }
                  title="Vs same month last year"
                >
                  {formatChangeVsYearAgo(yoy)} vs last year
                </span>
              </div>
            </div>
          );
        })}
      </div>
    </Section>
  );
}
