"use client";

import { useMemo, useState } from "react";
import dynamic from "next/dynamic";
import { formatRM } from "@/lib/core/format";
import { CalcCard, PriceInput, ResultRow } from "./calc-card";
import { SliderField } from "@/components/public/slider-field";

const AppreciationChart = dynamic(() => import("./appreciation-chart"), {
  ssr: false,
  loading: () => <div className="h-[260px] animate-pulse rounded-lg bg-muted" aria-hidden="true" />,
});

/** Capital appreciation projection: FV = P x (1 + g)^n. */
export default function CapitalAppreciation() {
  const [price, setPrice] = useState(500000);
  const [growth, setGrowth] = useState(4);
  const [years, setYears] = useState(10);

  const data = useMemo(() => {
    const points: { year: number; value: number }[] = [];
    for (let year = 0; year <= years; year++) {
      points.push({ year, value: price * Math.pow(1 + growth / 100, year) });
    }
    return points;
  }, [price, growth, years]);

  const futureValue = price * Math.pow(1 + growth / 100, years);
  const totalGain = futureValue - price;
  const totalGainPct = price > 0 ? (totalGain / price) * 100 : 0;

  return (
    <CalcCard assumptions="Compound growth model: future value = purchase price x (1 + growth)^years. Transaction costs, renovation, taxes and inflation are not included; Malaysian residential prices also move in cycles rather than a straight line.">
      <h3 className="font-serif text-lg font-semibold">Capital appreciation</h3>
      <div className="mt-4 grid gap-6 lg:grid-cols-2">
        <div className="space-y-4">
          <PriceInput id="ca-price" label="Purchase price" value={price} onChange={setPrice} />
          <SliderField
            id="ca-growth"
            label="Annual growth rate"
            display={`${growth}%`}
            min={0}
            max={10}
            step={0.5}
            value={growth}
            onChange={setGrowth}
          />
          <SliderField
            id="ca-years"
            label="Holding period"
            display={`${years} years`}
            min={1}
            max={30}
            step={1}
            value={years}
            onChange={setYears}
          />
          <div className="space-y-2.5 rounded-lg border p-4">
            <ResultRow label="Value today" value={formatRM(price)} />
            <div className="border-t pt-2.5">
              <ResultRow label={`Value after ${years} years`} value={formatRM(futureValue)} tone="bronze" />
            </div>
            <ResultRow label="Total gain" value={`${formatRM(totalGain)} (+${totalGainPct.toFixed(1)}%)`} />
            <ResultRow label="Average gain per year" value={formatRM(totalGain / Math.max(years, 1))} />
          </div>
        </div>
        <div className="rounded-lg border p-4">
          <p className="mb-3 text-sm font-medium">Projected value path</p>
          <AppreciationChart data={data} />
        </div>
      </div>
    </CalcCard>
  );
}
