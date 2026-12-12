/** Market intelligence page: state comparison table and median-psf-by-state chart section. */
import { Layers } from "lucide-react";
import { Section } from "@/components/layout/section";
import { EmptyState } from "@/components/shared/empty-state";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { formatPsfShort, formatRM } from "@/lib/core/format";
import { StatePsfChart } from "../charts";
import { CHANGE_VS_YEAR_AGO_NOTE, formatChangeVsYearAgo } from "@/components/public/market-change";
import type { MarketData } from "./market-types";

export async function StateSection({ data }: { data: Promise<MarketData> }) {
  const marketData = await data;
  if (!marketData.latestByState.length) {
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
      description={`Latest reported period per state. ${CHANGE_VS_YEAR_AGO_NOTE}`}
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
                <TableHead className="text-right">Vs same month last year</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {marketData.latestByState.map(({ stat, changeVsYearAgo: yoy }) => {
                return (
                  <TableRow key={stat.id}>
                    <TableCell className="font-medium">{stat.scopeValue}</TableCell>
                    <TableCell className="text-right tabular-nums">{formatRM(stat.medianPrice)}</TableCell>
                    <TableCell className="text-right tabular-nums">{formatPsfShort(stat.medianPsf)}</TableCell>
                    <TableCell className="text-right tabular-nums">{stat.volume.toLocaleString("en-MY")}</TableCell>
                    <TableCell
                      className={`text-right tabular-nums ${yoy == null ? "text-muted-foreground" : yoy >= 0 ? "text-emerald-700" : "text-destructive"}`}
                    >
                      {formatChangeVsYearAgo(yoy)}
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </div>
        <div className="rounded-lg border bg-card p-4 shadow-sm sm:p-6">
          <p className="mb-4 text-sm font-medium">Median psf by state</p>
          <StatePsfChart data={marketData.latestByState.map(({ stat }) => ({ state: stat.scopeValue, psf: stat.medianPsf }))} />
        </div>
      </div>
    </Section>
  );
}
