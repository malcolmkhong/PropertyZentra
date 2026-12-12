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
import { monthlyInstalment } from "@/components/finance/loan-math";
import { CalcCard, PriceInput, ResultRow } from "./calc-card";
import { SliderField } from "@/components/public/slider-field";

const CashFlowChart = dynamic(() => import("./cash-flow-chart"), {
  ssr: false,
  loading: () => <div className="h-[280px] animate-pulse rounded-lg bg-muted" aria-hidden="true" />,
});

/** Monthly and annual cash flow with a rent-growth projection. */
export default function CashFlow() {
  const [price, setPrice] = useState(500000);
  const [margin, setMargin] = useState(90);
  const [rate, setRate] = useState(4.0);
  const [tenure, setTenure] = useState(35);
  const [rent, setRent] = useState(2000);
  const [opex, setOpex] = useState(400);
  const [rentGrowth, setRentGrowth] = useState(3);

  const loan = Math.max(price * (margin / 100), 0);
  const instalment = monthlyInstalment(loan, rate, tenure);

  const projection = useMemo(() => {
    const rows: { year: number; rentMonthly: number; annual: number; cumulative: number }[] = [];
    let cumulative = 0;
    for (let year = 1; year <= 5; year++) {
      const rentMonthly = rent * Math.pow(1 + rentGrowth / 100, year - 1);
      const monthly = rentMonthly - opex - instalment;
      const annual = monthly * 12;
      cumulative += annual;
      rows.push({ year, rentMonthly, annual, cumulative });
    }
    return rows;
  }, [rent, rentGrowth, opex, instalment]);

  const chartData = projection.map((r) => ({ year: r.year, annual: r.annual, cumulative: r.cumulative }));

  return (
    <CalcCard assumptions="Instalment is fixed over the tenure; operating costs are held constant; rent grows at the slider rate from year 2. Vacancy, agent commission and income tax are not modelled.">
      <h3 className="font-serif text-lg font-semibold">Cash flow</h3>
      <div className="mt-4 grid gap-6 lg:grid-cols-2">
        <div className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <PriceInput id="cf-price" label="Purchase price" value={price} onChange={setPrice} />
            <PriceInput id="cf-rent" label="Monthly rent" value={rent} onChange={setRent} step={50} />
          </div>
          <PriceInput id="cf-opex" label="Monthly opex (maintenance, sinking fund)" value={opex} onChange={setOpex} step={25} />
          <SliderField
            id="cf-margin"
            label="Financing margin"
            display={`${margin}%`}
            min={50}
            max={100}
            step={5}
            value={margin}
            onChange={setMargin}
          />
          <SliderField
            id="cf-rate"
            label="Interest / profit rate (p.a.)"
            display={`${rate.toFixed(2)}%`}
            min={2.5}
            max={6}
            step={0.05}
            value={rate}
            onChange={setRate}
          />
          <SliderField
            id="cf-tenure"
            label="Tenure"
            display={`${tenure} years`}
            min={5}
            max={35}
            step={1}
            value={tenure}
            onChange={setTenure}
          />
          <SliderField
            id="cf-growth"
            label="Annual rent growth"
            display={`${rentGrowth}%`}
            min={0}
            max={8}
            step={0.5}
            value={rentGrowth}
            onChange={setRentGrowth}
          />

          <div className="space-y-2.5 rounded-lg border p-4">
            <ResultRow label="Loan amount" value={formatRM(loan)} />
            <ResultRow label="Monthly instalment" value={`-${formatRM(instalment)}`} />
            <ResultRow label="Monthly opex" value={`-${formatRM(opex)}`} />
            <div className="border-t pt-2.5">
              <ResultRow
                label="Year-1 monthly cash flow"
                value={`${formatRM(rent - opex - instalment)}`}
                tone="bronze"
              />
              <p className="mt-1 text-xs text-muted-foreground">
                {rent - opex - instalment >= 0 ? "Positive" : "Negative"} — you{" "}
                {rent - opex - instalment >= 0 ? "keep" : "top up"}{" "}
                {formatRM(Math.abs((rent - opex - instalment) * 12))} per year before tax.
              </p>
            </div>
          </div>
        </div>

        <div className="space-y-4">
          <div className="max-h-72 overflow-y-auto rounded-lg border">
            <Table>
              <TableHeader className="sticky top-0 z-10 bg-muted">
                <TableRow className="hover:bg-muted">
                  <TableHead>Year</TableHead>
                  <TableHead className="text-right">Monthly rent</TableHead>
                  <TableHead className="text-right">Monthly cash flow</TableHead>
                  <TableHead className="text-right">Annual</TableHead>
                  <TableHead className="text-right">Cumulative</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {projection.map((r) => (
                  <TableRow key={r.year}>
                    <TableCell>{r.year}</TableCell>
                    <TableCell className="text-right tabular-nums">{formatRM(r.rentMonthly)}</TableCell>
                    <TableCell
                      className={cn(
                        "text-right tabular-nums",
                        r.rentMonthly - opex - instalment < 0 && "text-destructive",
                      )}
                    >
                      {formatRM(r.rentMonthly - opex - instalment)}
                    </TableCell>
                    <TableCell
                      className={cn(
                        "text-right tabular-nums",
                        r.annual < 0 && "text-destructive",
                      )}
                    >
                      {formatRM(r.annual)}
                    </TableCell>
                    <TableCell
                      className={cn(
                        "text-right font-medium tabular-nums",
                        r.cumulative < 0 && "text-destructive",
                      )}
                    >
                      {formatRM(r.cumulative)}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
          <div className="rounded-lg border p-4">
            <p className="mb-3 text-sm font-medium">5-year cash flow projection</p>
            <CashFlowChart data={chartData} />
          </div>
        </div>
      </div>
    </CalcCard>
  );
}
