"use client";

/**
 * Amortised loan calculator with the principal / interest donut and the yearly schedule. Shared by
 * the /home-loan page (default: page layout, English, the page's starting values) and the chat's
 * `loan-calculator` block (`compact`: container-query layout for the dock, prefilled from the tool
 * result, labels in the dock language). The maths is in ./loan-math.
 */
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
import { fillText } from "@/lib/chat/chat-i18n";
import { formatRM } from "@/lib/core/format";
import { cn } from "@/lib/core/utils";
import { LOAN_RANGES, loanStartValues, monthlyInstalment, yearlySchedule, type LoanInputs } from "./loan-math";
import { LOAN_CALCULATOR_TEXT, type LoanCalculatorText } from "./loan-calculator-text";
import { SliderField } from "@/components/public/slider-field";

const AmortDonut = dynamic(() => import("./amort-donut"), {
  ssr: false,
  loading: () => <div className="h-[240px] animate-pulse rounded-lg bg-muted" aria-hidden="true" />,
});


/** Layout differences: the page uses viewport breakpoints; the block (`compact`) uses its container. */
const LAYOUT = {
  page: {
    root: "rounded-lg border bg-card p-4 shadow-sm sm:p-6",
    grid: "grid gap-6 lg:grid-cols-5",
    inputs: "space-y-5 lg:col-span-2",
    results: "space-y-4 lg:col-span-3",
    resultGrid: "grid grid-cols-2 gap-3",
    monthlyBox: "rounded-lg border border-bronze-100 bg-bronze-50 p-3 sm:col-span-2",
    monthlyValue: "mt-1.5 font-serif text-3xl font-semibold tabular-nums text-bronze-dark",
    donutBox: "rounded-lg border p-4",
    schedule: "mt-6",
    scheduleScroll: "max-h-96 overflow-auto rounded-lg border",
    donutHeight: 240,
  },
  compact: {
    root: "@container rounded-lg border bg-card p-3",
    grid: "grid gap-4 @[600px]:grid-cols-5",
    inputs: "space-y-4 @[600px]:col-span-2",
    results: "space-y-3 @[600px]:col-span-3",
    resultGrid: "grid grid-cols-2 gap-2",
    monthlyBox: "col-span-2 rounded-lg border border-bronze-100 bg-bronze-50 p-3",
    monthlyValue: "mt-1.5 font-serif text-2xl font-semibold tabular-nums text-bronze-dark @[420px]:text-3xl",
    donutBox: "rounded-lg border p-3",
    schedule: "mt-4",
    scheduleScroll: "max-h-64 overflow-auto rounded-lg border",
    donutHeight: 200,
  },
} as const;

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
export default function LoanCalculator({
  initial,
  compact = false,
  text = LOAN_CALCULATOR_TEXT.en,
  idPrefix = "loan",
  onInputsChange,
}: {
  /** starting values (the block prefills them from the tool result) */
  initial?: Partial<LoanInputs>;
  /** the chat block's container-query layout */
  compact?: boolean;
  text?: LoanCalculatorText;
  /** input ids are `${idPrefix}-price` …: unique per calculator on a page */
  idPrefix?: string;
  onInputsChange?: (inputs: LoanInputs) => void;
}) {
  const start = useMemo(() => loanStartValues(initial), [initial]);
  const [price, setPrice] = useState(start.price);
  const [downPct, setDownPct] = useState(start.downPct);
  const [rate, setRate] = useState(start.rate);
  const [tenure, setTenure] = useState(start.tenure);
  const [showAll, setShowAll] = useState(false);
  const layout = compact ? LAYOUT.compact : LAYOUT.page;
  const rateRange = [Math.min(LOAN_RANGES.rate[0], Math.floor(start.rate)), Math.max(LOAN_RANGES.rate[1], Math.ceil(start.rate))];
  const tenureRange = [Math.min(LOAN_RANGES.tenure[0], start.tenure), Math.max(LOAN_RANGES.tenure[1], start.tenure)];

  const change = (patch: Partial<LoanInputs>) => onInputsChange?.({ price, downPct, rate, tenure, ...patch });

  const loanAmount = Math.max(price * (1 - downPct / 100), 0);
  const instalment = monthlyInstalment(loanAmount, rate, tenure);
  const months = Math.round(tenure * 12);
  const totalRepayment = instalment * months;
  const totalInterest = Math.max(totalRepayment - loanAmount, 0);
  const schedule = useMemo(() => yearlySchedule(loanAmount, rate, tenure), [loanAmount, rate, tenure]);

  const donutData = useMemo(
    () => [
      { name: text.principal, value: Math.round(loanAmount), color: "#A88B63" },
      { name: text.totalInterest, value: Math.round(totalInterest), color: "#3C454D" },
    ],
    [loanAmount, totalInterest, text],
  );

  const firstYears = schedule.slice(0, 5);
  const restYears = schedule.slice(5);

  return (
    <div className={layout.root}>
      <div className={layout.grid}>
        {/* Inputs */}
        <div className={layout.inputs}>
          <div>
            <Label htmlFor={`${idPrefix}-price`} className="text-sm text-muted-foreground">
              {text.price}
            </Label>
            <div className="relative mt-2">
              <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-sm text-muted-foreground">
                RM
              </span>
              <Input
                id={`${idPrefix}-price`}
                type="number"
                inputMode="numeric"
                min={0}
                step={10000}
                className="min-h-11 pl-11"
                value={price}
                onChange={(e) => { const value = Math.max(0, e.target.valueAsNumber || 0); setPrice(value); change({ price: value }); }}
              />
            </div>
          </div>
          <SliderField
            id={`${idPrefix}-down`}
            label={text.downPayment}
            display={`${downPct}%`}
            min={LOAN_RANGES.downPct[0]}
            max={LOAN_RANGES.downPct[1]}
            step={1}
            value={downPct}
            onChange={(value) => { setDownPct(value); change({ downPct: value }); }}
          />
          <SliderField
            id={`${idPrefix}-rate`}
            label={text.rate}
            display={`${rate.toFixed(2)}%`}
            min={rateRange[0]}
            max={rateRange[1]}
            step={0.05}
            value={rate}
            onChange={(value) => { setRate(value); change({ rate: value }); }}
          />
          <SliderField
            id={`${idPrefix}-tenure`}
            label={text.tenure}
            display={fillText(text.years, { n: tenure })}
            min={tenureRange[0]}
            max={tenureRange[1]}
            step={1}
            value={tenure}
            onChange={(value) => { setTenure(value); change({ tenure: value }); }}
          />
        </div>

        {/* Results */}
        <div className={layout.results}>
          <div className={layout.resultGrid}>
            <div className={layout.monthlyBox}>
              <p className="text-xs font-medium uppercase tracking-wide text-bronze-dark">{text.monthly}</p>
              <p className={layout.monthlyValue}>
                {formatRM(instalment)}
              </p>
              <p className="mt-1 text-xs text-muted-foreground">
                {fillText(text.formula, { n: months })}
              </p>
            </div>
            <ResultBox label={text.loanAmount} value={formatRM(loanAmount)} />
            <ResultBox label={text.totalRepayment} value={formatRM(totalRepayment)} />
            <ResultBox label={text.totalInterest} value={formatRM(totalInterest)} />
            <ResultBox
              label={text.interestShare}
              value={`${loanAmount > 0 ? ((totalInterest / totalRepayment) * 100).toFixed(1) : "0.0"}%`}
            />
          </div>
          <div className={layout.donutBox}>
            <p className="mb-2 text-sm font-medium">{fillText(text.donutTitle, { n: tenure })}</p>
            <AmortDonut data={donutData} height={layout.donutHeight} />
          </div>
        </div>
      </div>

      {/* Yearly amortisation schedule */}
      <div className={layout.schedule}>
        <p className="mb-3 text-sm font-medium">{text.schedule}</p>
        <Collapsible open={showAll} onOpenChange={setShowAll}>
          <div className={layout.scheduleScroll}>
            <Table wrapperClassName="overflow-visible">
              <TableHeader className="sticky top-0 z-10 bg-muted">
                <TableRow className="hover:bg-muted">
                  <TableHead>{text.year}</TableHead>
                  <TableHead className="text-right">{text.principalPaid}</TableHead>
                  <TableHead className="text-right">{text.interestPaid}</TableHead>
                  <TableHead className="text-right">{text.balance}</TableHead>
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
                <Button variant="ghost" size="sm" className={cn("min-h-9 gap-1.5 text-bronze-dark", compact && "max-sm:min-h-11")}>
                  {showAll ? (
                    <>
                      <ChevronUp className="h-4 w-4" />
                      {text.showFirst}
                    </>
                  ) : (
                    <>
                      <ChevronDown className="h-4 w-4" />
                      {fillText(text.showAll, { n: schedule.length })}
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
          {text.assumptions}
        </p>
        <p className="text-xs font-medium text-bronze-dark">{text.disclaimer}</p>
      </div>
    </div>
  );
}
