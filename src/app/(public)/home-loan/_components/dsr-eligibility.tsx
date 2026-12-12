"use client";

import { useState } from "react";
import { AlertCircle, CheckCircle2, ShieldAlert } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { formatRM } from "@/lib/core/format";
import { monthlyInstalment, principalForInstalment } from "@/components/finance/loan-math";
import { SliderField } from "@/components/public/slider-field";

function verdictFor(dsr: number | null): { text: string; icon: typeof CheckCircle2; tone: string } | null {
  if (dsr == null) return null;
  if (dsr <= 60) {
    return {
      text: "Comfortably within most Malaysian banks' DSR bands. You should have financing room for this loan.",
      icon: CheckCircle2,
      tone: "text-emerald-700",
    };
  }
  if (dsr <= 70) {
    return {
      text: "Near the typical 70% cap. Expect tighter scrutiny — a longer tenure, co-applicant or smaller loan may be needed.",
      icon: ShieldAlert,
      tone: "text-bronze-dark",
    };
  }
  return {
    text: "Above the common 70% DSR cap. High risk of rejection at this income level — reduce commitments or the loan amount.",
    icon: AlertCircle,
    tone: "text-destructive",
  };
}

function NumberField({
  id,
  label,
  value,
  onChange,
  step = 500,
}: {
  id: string;
  label: string;
  value: number;
  onChange: (v: number) => void;
  step?: number;
}) {
  return (
    <div>
      <Label htmlFor={id} className="text-sm text-muted-foreground">
        {label}
      </Label>
      <div className="relative mt-2">
        <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-sm text-muted-foreground">
          RM
        </span>
        <Input
          id={id}
          type="number"
          inputMode="numeric"
          min={0}
          step={step}
          className="min-h-11 pl-11"
          value={value}
          onChange={(e) => onChange(Math.max(0, e.target.valueAsNumber || 0))}
        />
      </div>
    </div>
  );
}

/** DSR eligibility checker with indicative borrowing capacity. */
export default function DsrEligibility() {
  const [grossIncome, setGrossIncome] = useState(8500);
  const [netIncome, setNetIncome] = useState(7000);
  const [commitments, setCommitments] = useState(1200);
  const [price, setPrice] = useState(650000);
  const [downPct, setDownPct] = useState(10);
  const [rate, setRate] = useState(4.0);
  const [tenure, setTenure] = useState(35);

  const loanAmount = Math.max(price * (1 - downPct / 100), 0);
  const instalment = monthlyInstalment(loanAmount, rate, tenure);

  const dsrGross = grossIncome > 0 ? ((commitments + instalment) / grossIncome) * 100 : null;
  const dsrNet = netIncome > 0 ? ((commitments + instalment) / netIncome) * 100 : null;
  const maxInstalment = grossIncome * 0.7;
  const capacityLoan = principalForInstalment(maxInstalment, rate, tenure);
  const capacityProperty = capacityLoan / 0.9; // backed out at a 90% financing margin
  const verdict = verdictFor(dsrGross);

  const dsrBarPct = dsrGross == null ? 0 : Math.min(dsrGross, 100);

  return (
    <div className="rounded-lg border bg-card p-4 shadow-sm sm:p-6">
      <div className="grid gap-6 lg:grid-cols-2">
        {/* Inputs */}
        <div className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <NumberField id="dsr-gross" label="Monthly gross income" value={grossIncome} onChange={setGrossIncome} step={500} />
            <NumberField id="dsr-net" label="Monthly net income" value={netIncome} onChange={setNetIncome} step={500} />
          </div>
          <NumberField
            id="dsr-commitments"
            label="Existing monthly commitments (loans, cards)"
            value={commitments}
            onChange={setCommitments}
            step={100}
          />
          <NumberField id="dsr-price" label="Property price" value={price} onChange={setPrice} step={10000} />
          <SliderField
            id="dsr-down"
            label="Down payment"
            display={`${downPct}%`}
            min={0}
            max={50}
            step={1}
            value={downPct}
            onChange={setDownPct}
          />
          <SliderField
            id="dsr-rate"
            label="Interest / profit rate (p.a.)"
            display={`${rate.toFixed(2)}%`}
            min={2.5}
            max={6}
            step={0.05}
            value={rate}
            onChange={setRate}
          />
          <SliderField
            id="dsr-tenure"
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
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div className="rounded-lg border border-bronze-100 bg-bronze-50 p-3">
              <p className="text-xs font-medium uppercase tracking-wide text-bronze-dark">New monthly instalment</p>
              <p className="mt-1.5 font-serif text-xl font-semibold tabular-nums text-bronze-dark">
                {formatRM(instalment)}
              </p>
            </div>
            <div className="rounded-lg bg-muted p-3">
              <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Max instalment at 70% DSR</p>
              <p className="mt-1.5 text-lg font-semibold tabular-nums">{formatRM(maxInstalment)}</p>
            </div>
            <div className="rounded-lg bg-muted p-3">
              <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Indicative borrowing capacity</p>
              <p className="mt-1.5 text-lg font-semibold tabular-nums">{formatRM(capacityLoan)}</p>
              <p className="mt-0.5 text-xs text-muted-foreground">≈ {formatRM(capacityProperty, { compact: true })} property at 90% margin</p>
            </div>
            <div className="rounded-lg bg-muted p-3">
              <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Headroom</p>
              <p className="mt-1.5 text-lg font-semibold tabular-nums">
                {formatRM(Math.max(maxInstalment - instalment - commitments, 0) )}
              </p>
              <p className="mt-0.5 text-xs text-muted-foreground">extra instalment before hitting 70%</p>
            </div>
          </div>

          <div className="rounded-lg border p-4">
            <div className="mb-2 flex items-center justify-between text-sm">
              <span className="text-muted-foreground">DSR (gross income basis)</span>
              <span className={`font-semibold tabular-nums ${dsrGross != null && dsrGross > 70 ? "text-destructive" : "text-foreground"}`}>
                {dsrGross == null ? "—" : `${dsrGross.toFixed(1)}%`}
              </span>
            </div>
            <div className="h-2.5 w-full overflow-hidden rounded-full bg-muted">
              <div
                className={`h-full rounded-full transition-all ${dsrGross == null ? "w-0" : dsrGross <= 60 ? "bg-bronze" : dsrGross <= 70 ? "bg-bronze-dark" : "bg-destructive"}`}
                style={{ width: `${dsrBarPct}%` }}
                role="progressbar"
                aria-valuenow={Math.round(dsrBarPct)}
                aria-valuemin={0}
                aria-valuemax={100}
                aria-label="Debt service ratio"
              />
            </div>
            <div className="mt-1 flex justify-between text-xs text-muted-foreground">
              <span>0%</span>
              <span>60%</span>
              <span>70% cap</span>
              <span>100%</span>
            </div>
            {dsrNet != null && (
              <p className="mt-3 text-xs text-muted-foreground">
                For reference, DSR on a net income basis: <span className="font-medium text-foreground">{dsrNet.toFixed(1)}%</span>
              </p>
            )}
          </div>

          {verdict && (
            <div className={`flex items-start gap-2.5 rounded-lg border p-3 ${verdict.tone}`}>
              <verdict.icon className="mt-0.5 h-4 w-4 shrink-0" />
              <p className="text-sm">{verdict.text}</p>
            </div>
          )}
        </div>
      </div>

      <div className="mt-4 space-y-1 border-t pt-4">
        <p className="text-xs text-muted-foreground">
          DSR = (existing commitments + new instalment) / monthly gross income. Assumes a 90% financing margin for the
          capacity estimate and excludes other obligations such as dependants' costs and credit card floors.
        </p>
        <p className="text-xs font-medium text-bronze-dark">
          Banks apply their own DSR bands and policies — this is an estimate only.
        </p>
      </div>
    </div>
  );
}
