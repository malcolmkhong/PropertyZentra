"use client";

import { useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { formatRM } from "@/lib/core/format";
import { cn } from "@/lib/core/utils";
import { monthlyInstalment } from "@/components/finance/loan-math";
import { SliderField } from "@/components/public/slider-field";

type Scenario = {
  label: string;
  price: number;
  downPct: number;
  rate: number;
  tenure: number;
};

const INITIAL: Scenario[] = [
  { label: "Scenario A", price: 650000, downPct: 10, rate: 4.0, tenure: 35 },
  { label: "Scenario B", price: 650000, downPct: 10, rate: 3.8, tenure: 35 },
  { label: "Scenario C", price: 650000, downPct: 10, rate: 4.0, tenure: 30 },
];

function computeScenario(scenario: Scenario) {
  const loan = Math.max(scenario.price * (1 - scenario.downPct / 100), 0);
  const monthly = monthlyInstalment(loan, scenario.rate, scenario.tenure);
  const totalInterest = Math.max(monthly * Math.round(scenario.tenure * 12) - loan, 0);
  return { loan, monthly, totalInterest };
}

/** Side-by-side loan scenario comparison (3 columns). */
export default function ScenarioComparison() {
  const [scenarios, setScenarios] = useState<Scenario[]>(INITIAL);

  const results = scenarios.map(computeScenario);
  const cheapestIndex = results.reduce(
    (bestIndex, result, index) => (results[bestIndex].monthly > result.monthly ? index : bestIndex),
    0,
  );

  function updateScenario(scenarioIndex: number, patch: Partial<Scenario>) {
    setScenarios((prev) => prev.map((scenario, index) => (index === scenarioIndex ? { ...scenario, ...patch } : scenario)));
  }

  return (
    <div className="rounded-lg border bg-card p-4 shadow-sm sm:p-6">
      <div className="grid gap-4 md:grid-cols-3">
        {scenarios.map((scenario, index) => {
          const result = results[index];
          const isCheapest = index === cheapestIndex;
          return (
            <div
              key={scenario.label}
              className={cn(
                "rounded-lg border p-4",
                isCheapest && "border-bronze bg-bronze-50/60 ring-1 ring-bronze",
              )}
            >
              <div className="mb-4 flex items-center justify-between">
                <p className="font-medium">{scenario.label}</p>
                {isCheapest && <Badge className="bg-bronze text-white hover:bg-bronze">Lowest monthly</Badge>}
              </div>
              <div className="space-y-4">
                <div>
                  <Label htmlFor={`sc-price-${index}`} className="text-xs text-muted-foreground">
                    Property price
                  </Label>
                  <div className="relative mt-1.5">
                    <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-xs text-muted-foreground">
                      RM
                    </span>
                    <Input
                      id={`sc-price-${index}`}
                      type="number"
                      inputMode="numeric"
                      min={0}
                      step={10000}
                      className="min-h-11 pl-10"
                      value={scenario.price}
                      onChange={(e) => updateScenario(index, { price: Math.max(0, e.target.valueAsNumber || 0) })}
                    />
                  </div>
                </div>
                <SliderField
                  id={`sc-rate-${index}`}
                  label="Rate (p.a.)"
                  display={`${scenario.rate.toFixed(2)}%`}
                  min={2.5}
                  max={6}
                  step={0.05}
                  value={scenario.rate}
                  onChange={(v) => updateScenario(index, { rate: v })}
                />
                <SliderField
                  id={`sc-tenure-${index}`}
                  label="Tenure"
                  display={`${scenario.tenure} yrs`}
                  min={5}
                  max={35}
                  step={1}
                  value={scenario.tenure}
                  onChange={(v) => updateScenario(index, { tenure: v })}
                />
                <SliderField
                  id={`sc-down-${index}`}
                  label="Down payment"
                  display={`${scenario.downPct}%`}
                  min={0}
                  max={50}
                  step={1}
                  value={scenario.downPct}
                  onChange={(v) => updateScenario(index, { downPct: v })}
                />
              </div>

              <dl className="mt-4 space-y-2 border-t pt-4 text-sm">
                <div className="flex items-center justify-between">
                  <dt className="text-muted-foreground">Loan amount</dt>
                  <dd className="font-medium tabular-nums">{formatRM(result.loan)}</dd>
                </div>
                <div className="flex items-center justify-between">
                  <dt className="text-muted-foreground">Monthly instalment</dt>
                  <dd className={cn("font-semibold tabular-nums", isCheapest && "text-bronze-dark")}>
                    {formatRM(result.monthly)}
                  </dd>
                </div>
                <div className="flex items-center justify-between">
                  <dt className="text-muted-foreground">Total interest</dt>
                  <dd className="font-medium tabular-nums">{formatRM(result.totalInterest)}</dd>
                </div>
              </dl>
            </div>
          );
        })}
      </div>

      <div className="mt-4 space-y-1 border-t pt-4">
        <p className="text-xs text-muted-foreground">
          All scenarios use the same amortised instalment formula; adjust any input and the comparison updates instantly.
        </p>
        <p className="text-xs font-medium text-bronze-dark">For indication only — banks quote different spreads by profile and package.</p>
      </div>
    </div>
  );
}
