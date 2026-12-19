/** Market intelligence page: methodology & sources section (data source, reporting period, coverage notes). */
import { CalendarClock, Database, Info } from "lucide-react";
import { Section } from "@/components/layout/section";
import { formatDateTime, formatPeriod } from "@/lib/core/format";
import { CHANGE_VS_YEAR_AGO_NOTE } from "@/components/public/market-change";
import type { MarketData } from "./market-types";

export async function MethodologySection({ data }: { data: Promise<MarketData> }) {
  const marketData = await data;
  const natCount = marketData.national.length;
  const stateCount = marketData.latestByState.length;
  const areaCount = marketData.latestByArea.length;
  const typeCount = marketData.latestByType.length;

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
                  {marketData.latestPeriod ? `${formatPeriod(marketData.latestPeriod)} (${marketData.latestPeriod})` : "No periods published yet"}
                </dd>
              </div>
            </div>
            <div className="flex gap-3">
              <Info className="mt-0.5 h-4 w-4 shrink-0 text-bronze" />
              <div>
                <dt className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Data timestamps</dt>
                <dd className="mt-1 text-sm">{marketData.lastUpdated ? formatDateTime(marketData.lastUpdated) : "—"}</dd>
              </div>
            </div>
          </dl>

          <div className="border-t pt-4">
            <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Coverage</p>
            <ul className="mt-2 space-y-1 text-sm text-muted-foreground">
              <li>{natCount} monthly national periods; {stateCount} states, {areaCount} areas and {typeCount} property types tracked monthly.</li>
              <li>Median price and psf are period medians across the sample series; transaction volume counts records per period.</li>
              <li>
                State, area and type rows: {CHANGE_VS_YEAR_AGO_NOTE} A published year-on-year figure is used when the data source provides one.
              </li>
              <li>KPI transaction volume is the sum of the latest 12 national monthly periods, not an official annual NAPIC total.</li>
            </ul>
          </div>

          <p className="rounded-lg bg-bronze-50 p-3 text-sm text-charcoal">
            Sample market data for demonstration — official NAPIC/JPPH figures will replace them when the live source is connected. Figures are
            indicative only and should be verified against official NAPIC/JPPH records before any purchase decision.
          </p>
      </div>
    </Section>
  );
}
