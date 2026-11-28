"use client";

import { useMemo, useState } from "react";
import dynamic from "next/dynamic";
import { ChevronDown, ChevronUp } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Collapsible,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { formatRM } from "@/lib/format";
import { monthlyInstalment, yearlySchedule } from "./loan-math";
import { SliderField } from "./slider-field";

const AmortDonut = dynamic(() => import("./amort-donut"), {
  ssr: false,
  loading: () => <div className="h-[240px] animate-pulse rounded-lg bg-muted" aria-hidden="true" />,
});

function ResultBox({ label, value, emphasis }: { label: string; value: string; emphasis?: boolean }) {
  return (
    <div className="rounded-lg bg-muted p-3">
      <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">{label}</p>
      <p
        className={`mt-1.5 tabular-nums ${emphasis ? "font-serif text-2xl font-semibold text-bronze-dark" : "text-lg font-semibold"}`}
      >
        {value}
      </p>
    </div>
  );
}

/** Main amortised loan calculator with donut split and yearly schedule. */
export default function LoanCalculator() {
  const [price, setPrice] = useState(650000);
  const [downPct, setDownPct] = useState(10);
  const [rate, setRate] = useState(4.0);
  const [tenure, setTenure] = useState(35);
  const [showAll, setShowAll] = useState(false);

  const loanAmount = Math.max(price * (1 - downPct / 100), 0);
  const instalment = monthlyInstalment(loanAmount, rate, tenure);
  const months = Math.round(tenure * 12);
  const totalRepayment = instalment * months;
  const totalInterest = Math.max(totalRepayment - loanAmount, 0);
  const schedule = useMemo(() => yearlySchedule(loanAmount, rate, tenure), [loanAmount, rate, tenure]);

  const donutData = useMemo(
    () => [
      { name: "Principal", value: Math.round(loanAmount), color: "#A88B63" },
      { name: "Total interest", value: Math.round(totalInterest), color: "#3C454D" },
    ],
    [loanAmount, totalInterest],
  );

  const firstYears = schedule.slice(0, 5);
  const restYears = schedule.slice(5);

  return (
    <div className="rounded-lg border bg-card p-4 shadow-sm sm:p-6">
      <div className="grid gap-6 lg:grid-cols-5">
        {/* Inputs */}
        <div className="space-y-5 lg:col-span-2">
          <div>
            <Label htmlFor="loan-price" className="text-sm text-muted-foreground">
              Property price
            </Label>
            <div className="relative mt-2">
              <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-sm text-muted-foreground">
                RM
              </span>
              <Input
                id="loan-price"
                type="number"
                inputMode="numeric"
                min={0}
                step={10000}
                className="min-h-11 pl-11"
                value={price}
                onChange={(e) => setPrice(Math.max(0, e.target.valueAsNumber || 0))}
              />
            </div>
          </div>
          <SliderField
            id="loan-down"
            label="Down payment"
            display={`${downPct}%`}
            min={0}
            max={50}
            step={1}
            value={downPct}
            onChange={setDownPct}
          />
          <SliderField
            id="loan-rate"
            label="Interest / profit rate (p.a.)"
            display={`${rate.toFixed(2)}%`}
            min={2.5}
            max={6}
            step={0.05}
            value={rate}
            onChange={setRate}
          />
          <SliderField
            id="loan-tenure"
            label="Tenure"
            display={`${tenure} years`}
            min={5}
            max={35}
            step={1}
            value={tenure}
            onChange={setTenure}
          />
        </div>

        {/* Results */}
        <div className="space-y-4 lg:col-span-3">
          <div className="grid grid-cols-2 gap-3">
            <div className="rounded-lg border border-bronze-100 bg-bronze-50 p-3 sm:col-span-2">
              <p className="text-xs font-medium uppercase tracking-wide text-bronze-dark">Monthly instalment</p>
              <p className="mt-1.5 font-serif text-3xl font-semibold tabular-nums text-bronze-dark">
                {formatRM(instalment)}
              </p>
              <p className="mt-1 text-xs text-muted-foreground">
                M = P x i / (1 - (1 + i)^-n), i = monthly rate, n = {months} payments
              </p>
            </div>
            <ResultBox label="Loan amount" value={formatRM(loanAmount)} />
            <ResultBox label="Total repayment" value={formatRM(totalRepayment)} />
            <ResultBox label="Total interest" value={formatRM(totalInterest)} />
            <ResultBox
              label="Interest share"
              value={`${loanAmount > 0 ? ((totalInterest / totalRepayment) * 100).toFixed(1) : "0.0"}%`}
            />
          </div>
          <div className="rounded-lg border p-4">
            <p className="mb-2 text-sm font-medium">Principal vs interest over {tenure} years</p>
            <AmortDonut data={donutData} />
          </div>
        </div>
      </div>

      {/* Yearly amortisation schedule */}
      <div className="mt-6">
        <p className="mb-3 text-sm font-medium">Yearly amortisation schedule</p>
        <Collapsible open={showAll} onOpenChange={setShowAll}>
          <div className="max-h-96 overflow-y-auto rounded-lg border">
            <Table>
              <TableHeader className="sticky top-0 z-10 bg-muted">
                <TableRow className="hover:bg-muted">
                  <TableHead>Year</TableHead>
                  <TableHead className="text-right">Principal paid</TableHead>
                  <TableHead className="text-right">Interest paid</TableHead>
                  <TableHead className="text-right">Balance</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {(showAll ? schedule : firstYears).map((r) => (
                  <TableRow key={r.year}>
                    <TableCell>{r.year}</TableCell>
                    <TableCell className="text-right tabular-nums">{formatRM(r.principalPaid)}</TableCell>
                    <TableCell className="text-right tabular-nums">{formatRM(r.interestPaid)}</TableCell>
                    <TableCell className="text-right tabular-nums">{formatRM(r.balance)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
          {restYears.length > 0 && (
            <div className="mt-2 text-center">
              <CollapsibleTrigger asChild>
                <Button variant="ghost" size="sm" className="min-h-9 gap-1.5 text-bronze-dark">
                  {showAll ? (
                    <>
                      <ChevronUp className="h-4 w-4" />
                      Show first 5 years
                    </>
                  ) : (
                    <>
                      <ChevronDown className="h-4 w-4" />
                      Show all {schedule.length} years
                    </>
                  )}
                </Button>
              </CollapsibleTrigger>
            </div>
          )}
        </Collapsible>
      </div>

      <div className="mt-4 space-y-1 border-t pt-4">
        <p className="text-xs text-muted-foreground">
          Assumes a standard reducing-balance amortised loan with monthly rests; excludes MRTA/MLTA premiums,
          legal fees, stamp duty and recurring charges. First-time buyer stamp duty reliefs are not applied.
        </p>
        <p className="text-xs font-medium text-bronze-dark">For indication only — confirm actual rates and offers with lenders.</p>
      </div>
    </div>
  );
}
