"use client";

import { useState } from "react";
import Link from "next/link";
import { ArrowRight, Landmark } from "lucide-react";
import { Slider } from "@/components/ui/slider";
import { formatRM } from "@/lib/format";

/** Standard amortisation: M = L * r(1+r)^n / ((1+r)^n - 1). */
export function monthlyInstalment(loan: number, ratePct: number, years: number): number {
  const r = ratePct / 100 / 12;
  const n = years * 12;
  if (loan <= 0) return 0;
  if (r === 0) return loan / n;
  const f = Math.pow(1 + r, n);
  return (loan * r * f) / (f - 1);
}

/**
 * Inline mortgage estimate for the property detail page.
 * Defaults: 90% financing (10-30% margin slider), 4.0% p.a., 35 years —
 * indicative only, link out to the full calculator.
 */
export function MortgageEstimate({ price }: { price: number }) {
  const [downPct, setDownPct] = useState(20);
  const [rate, setRate] = useState(4.0);
  const [years, setYears] = useState(35);

  const loan = Math.max(0, price * (1 - downPct / 100));
  const monthly = monthlyInstalment(loan, rate, years);
  const totalInterest = Math.max(0, monthly * years * 12 - loan);

  return (
    <div className="rounded-lg border bg-card p-4 shadow-sm sm:p-5">
      <div className="space-y-5">
        <div>
          <div className="mb-2 flex items-center justify-between text-sm">
            <span className="text-muted-foreground">Down payment</span>
            <span className="font-medium text-foreground">
              {downPct}% <span className="text-muted-foreground">({formatRM((price * downPct) / 100)})</span>
            </span>
          </div>
          <Slider
            value={[downPct]}
            min={10}
            max={30}
            step={1}
            onValueChange={(v) => setDownPct(v[0] ?? 20)}
            aria-label="Down payment percentage"
          />
        </div>

        <div>
          <div className="mb-2 flex items-center justify-between text-sm">
            <span className="text-muted-foreground">Interest rate (indicative)</span>
            <span className="font-medium text-foreground">{rate.toFixed(1)}% p.a.</span>
          </div>
          <Slider
            value={[rate]}
            min={2.5}
            max={5.5}
            step={0.1}
            onValueChange={(v) => setRate(v[0] ?? 4.0)}
            aria-label="Interest rate"
          />
        </div>

        <div>
          <div className="mb-2 flex items-center justify-between text-sm">
            <span className="text-muted-foreground">Loan tenure</span>
            <span className="font-medium text-foreground">{years} years</span>
          </div>
          <Slider
            value={[years]}
            min={5}
            max={35}
            step={1}
            onValueChange={(v) => setYears(v[0] ?? 35)}
            aria-label="Loan tenure in years"
          />
        </div>
      </div>

      <div className="mt-5 grid gap-3 rounded-lg bg-bronze-50 p-4 sm:grid-cols-3">
        <div>
          <p className="text-xs uppercase tracking-wide text-bronze-dark">Monthly instalment</p>
          <p className="mt-1 font-serif text-2xl font-semibold text-foreground">{formatRM(monthly)}</p>
        </div>
        <div>
          <p className="text-xs uppercase tracking-wide text-muted-foreground">Loan amount</p>
          <p className="mt-1 font-serif text-lg font-semibold text-foreground">{formatRM(loan)}</p>
        </div>
        <div>
          <p className="text-xs uppercase tracking-wide text-muted-foreground">Total interest</p>
          <p className="mt-1 font-serif text-lg font-semibold text-foreground">{formatRM(totalInterest)}</p>
        </div>
      </div>

      <div className="mt-4 flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
        <span className="inline-flex items-center gap-1.5">
          <Landmark className="h-3.5 w-3.5" aria-hidden />
          Indicative estimate at flat rate — actual offers depend on bank assessment.
        </span>
        <Link
          href="/home-loan"
          className="inline-flex items-center gap-1 font-medium text-bronze-dark hover:underline"
        >
          Full calculator
          <ArrowRight className="h-3.5 w-3.5" aria-hidden />
        </Link>
      </div>
    </div>
  );
}
