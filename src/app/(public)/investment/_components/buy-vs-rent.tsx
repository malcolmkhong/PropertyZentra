"use client";

import { useMemo, useState } from "react";
import dynamic from "next/dynamic";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { formatRM } from "@/lib/core/format";
import { cn } from "@/lib/core/utils";
import {
  loanStampDuty,
  monthlyInstalment,
  motStampDuty,
  spaLegalFees,
} from "@/components/finance/loan-math";
import { CalcCard, PriceInput, ResultRow } from "./calc-card";
import { SliderField } from "@/components/public/slider-field";

const BuyRentChart = dynamic(() => import("./buy-rent-chart"), {
  ssr: false,
  loading: () => <div className="h-[280px] animate-pulse rounded-lg bg-muted" aria-hidden="true" />,
});

/** Buy vs rent: cumulative out-of-pocket cost over the comparison window. */
export default function BuyVsRent() {
  const [price, setPrice] = useState(500000);
  const [downPct, setDownPct] = useState(10);
  const [rate, setRate] = useState(4.0);
  const [tenure, setTenure] = useState(35);
  const [rent, setRent] = useState(1800);
  const [rentGrowth, setRentGrowth] = useState(3);
  const [years, setYears] = useState(10);

  const model = useMemo(() => {
    const loan = Math.max(price * (1 - downPct / 100), 0);
    const instalment = monthlyInstalment(loan, rate, tenure);
    const upfront = downPct / 100 * price + motStampDuty(price) + loanStampDuty(loan) + spaLegalFees(price);

    const rows: { year: number; buy: number; rent: number }[] = [];
    let rentCumulative = 0;
    let buyCumulative = upfront;
    for (let year = 1; year <= years; year++) {
      buyCumulative += instalment * 12;
      rentCumulative += rent * Math.pow(1 + rentGrowth / 100, year - 1) * 12;
      rows.push({ year, buy: buyCumulative, rent: rentCumulative });
    }
    const crossover = rows.find((row) => row.buy <= row.rent)?.year ?? null;
    const last = rows[rows.length - 1];
    return { loan, instalment, upfront, rows, crossover, last };
  }, [price, downPct, rate, tenure, rent, rentGrowth, years]);

  const verdict = (() => {
    const { last, crossover } = model;
    if (!last) return null;
    const diff = last.buy - last.rent;
    if (diff <= 0) {
      return `After ${years} years, buying costs ${formatRM(Math.abs(diff))} less than renting at these inputs — and that is before counting any equity or resale value you build. Renting only catches up if rates rise or rents fall.`;
    }
    if (crossover != null) {
      return `Renting costs ${formatRM(diff)} less over ${years} years at these inputs, but the lines cross around year ${crossover} — hold longer than that and buying starts to win on pure cost (excluding equity, maintenance and taxes).`;
    }
    return `Renting costs ${formatRM(diff)} less over ${years} years at these inputs, with no crossover inside the window. Buying generally needs a longer horizon, lower rates or stronger rent growth to break even on cash cost alone.`;
  })();

  return (
    <CalcCard assumptions="Buying includes down payment, MOT stamp duty (1%/2%/3%/4% tiers), 0.5% loan agreement duty and SPA legal fees, then fixed instalments. Renting grows at the slider rate. Excludes maintenance, agency fee, MRTA, taxes, and property appreciation or equity on the buy path.">
      <h3 className="font-serif text-lg font-semibold">Buy vs rent</h3>
      <div className="mt-4 grid gap-6 lg:grid-cols-2">
        <div className="space-y-4">
          <PriceInput id="br-price" label="Property price (buy path)" value={price} onChange={setPrice} />
          <PriceInput id="br-rent" label="Monthly rent (rent path)" value={rent} onChange={setRent} step={50} />
          <div className="grid gap-4 sm:grid-cols-2">
            <SliderField
              id="br-down"
              label="Down payment"
              display={`${downPct}%`}
              min={0}
              max={50}
              step={1}
              value={downPct}
              onChange={setDownPct}
            />
            <SliderField
              id="br-rate"
              label="Rate (p.a.)"
              display={`${rate.toFixed(2)}%`}
              min={2.5}
              max={6}
              step={0.05}
              value={rate}
              onChange={setRate}
            />
            <SliderField
              id="br-tenure"
              label="Tenure"
              display={`${tenure} yrs`}
              min={5}
              max={35}
              step={1}
              value={tenure}
              onChange={setTenure}
            />
            <SliderField
              id="br-growth"
              label="Rent growth"
              display={`${rentGrowth}%`}
              min={0}
              max={8}
              step={0.5}
              value={rentGrowth}
              onChange={setRentGrowth}
            />
          </div>
          <SliderField
            id="br-years"
            label="Comparison window"
            display={`${years} years`}
            min={5}
            max={30}
            step={1}
            value={years}
            onChange={setYears}
          />
          <div className="space-y-2.5 rounded-lg border p-4">
            <ResultRow label="Upfront buy costs (duty + legal + down payment)" value={formatRM(model.upfront)} />
            <ResultRow label="Monthly instalment" value={formatRM(model.instalment)} />
            <ResultRow label={`Buy cumulative cost at year ${years}`} value={formatRM(model.last?.buy ?? 0)} />
            <div className="border-t pt-2.5">
              <ResultRow
                label={`Rent cumulative cost at year ${years}`}
                value={formatRM(model.last?.rent ?? 0)}
                tone="bronze"
              />
            </div>
          </div>
          {verdict && (
            <p className="rounded-lg bg-bronze-50 p-3 text-sm leading-relaxed text-charcoal">{verdict}</p>
          )}
        </div>

        <div className="space-y-4">
          <div className="max-h-72 overflow-y-auto rounded-lg border">
            <Table>
              <TableHeader className="sticky top-0 z-10 bg-muted">
                <TableRow className="hover:bg-muted">
                  <TableHead>Year</TableHead>
                  <TableHead className="text-right">Buy cumulative</TableHead>
                  <TableHead className="text-right">Rent cumulative</TableHead>
                  <TableHead className="text-right">Difference</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {model.rows.map((r) => {
                  const diff = r.buy - r.rent;
                  return (
                    <TableRow key={r.year}>
                      <TableCell>{r.year}</TableCell>
                      <TableCell className="text-right tabular-nums">{formatRM(r.buy)}</TableCell>
                      <TableCell className="text-right tabular-nums">{formatRM(r.rent)}</TableCell>
                      <TableCell
                        className={cn(
                          "text-right tabular-nums",
                          diff <= 0 ? "text-emerald-700" : "text-destructive",
                        )}
                      >
                        {diff >= 0 ? "+" : "-"}
                        {formatRM(Math.abs(diff))}
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </div>
          <div className="rounded-lg border p-4">
            <p className="mb-3 text-sm font-medium">Cumulative cost: buying vs renting</p>
            <BuyRentChart data={model.rows} />
          </div>
        </div>
      </div>
    </CalcCard>
  );
}
