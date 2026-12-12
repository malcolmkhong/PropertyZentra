/** Market intelligence page: national price trend chart section (last 24 monthly periods). */
import { Section } from "@/components/layout/section";
import { NationalTrendChart } from "../charts";
import type { MarketData } from "./market-types";

export async function TrendSection({ data }: { data: Promise<MarketData> }) {
  const marketData = await data;
  if (!marketData.national.length) return null;
  const points = marketData.national.slice(-24).map((r) => ({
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
