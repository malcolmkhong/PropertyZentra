"use client";

import { useState } from "react";
import { CalcCard, PriceInput, ResultRow } from "./calc-card";
import { SliderField } from "@/components/public/slider-field";
import { formatRM } from "@/lib/core/format";

/** Rental yield: gross and net yield from price, rent, costs and vacancy. */
export default function RentalYield() {
  const [price, setPrice] = useState(500000);
  const [rent, setRent] = useState(2000);
  const [annualCosts, setAnnualCosts] = useState(1200);
  const [maintenance, setMaintenance] = useState(250);
  const [vacancyWeeks, setVacancyWeeks] = useState(2);

  const grossAnnualRent = rent * 12;
  const weeklyRent = (rent * 12) / 52;
  const vacancyLoss = vacancyWeeks * weeklyRent;
  const annualMaintenance = maintenance * 12;
  const netAnnualIncome = grossAnnualRent - annualCosts - annualMaintenance - vacancyLoss;
  const grossYield = price > 0 ? (grossAnnualRent / price) * 100 : 0;
  const netYield = price > 0 ? (netAnnualIncome / price) * 100 : 0;

  return (
    <CalcCard assumptions="Gross yield = (monthly rent x 12) / purchase price. Net yield subtracts quit rent and assessment, monthly maintenance, and rent lost to vacancy (weekly rent = monthly x 12 / 52).">
      <h3 className="font-serif text-lg font-semibold">Rental yield</h3>
      <div className="mt-4 grid gap-6 lg:grid-cols-2">
        <div className="space-y-4">
          <PriceInput id="ry-price" label="Purchase price" value={price} onChange={setPrice} />
          <PriceInput id="ry-rent" label="Monthly rent" value={rent} onChange={setRent} step={50} />
          <PriceInput
            id="ry-costs"
            label="Annual costs (quit rent + assessment)"
            value={annualCosts}
            onChange={setAnnualCosts}
            step={100}
          />
          <PriceInput
            id="ry-maint"
            label="Maintenance fee (per month)"
            value={maintenance}
            onChange={setMaintenance}
            step={10}
          />
          <SliderField
            id="ry-vacancy"
            label="Vacancy"
            display={`${vacancyWeeks} week${vacancyWeeks === 1 ? "" : "s"} / year`}
            min={0}
            max={12}
            step={1}
            value={vacancyWeeks}
            onChange={setVacancyWeeks}
          />
        </div>

        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div className="rounded-lg border border-bronze-100 bg-bronze-50 p-3">
              <p className="text-xs font-medium uppercase tracking-wide text-bronze-dark">Gross yield</p>
              <p className="mt-1.5 font-serif text-2xl font-semibold tabular-nums text-bronze-dark">
                {grossYield.toFixed(2)}%
              </p>
            </div>
            <div className="rounded-lg border border-bronze-100 bg-bronze-50 p-3">
              <p className="text-xs font-medium uppercase tracking-wide text-bronze-dark">Net yield</p>
              <p className="mt-1.5 font-serif text-2xl font-semibold tabular-nums text-bronze-dark">
                {netYield.toFixed(2)}%
              </p>
            </div>
          </div>
          <div className="space-y-2.5 rounded-lg bg-muted p-4">
            <ResultRow label="Gross annual rent" value={formatRM(grossAnnualRent)} />
            <ResultRow label="Rent lost to vacancy" value={`-${formatRM(vacancyLoss)}`} />
            <ResultRow label="Annual costs (quit rent + assessment)" value={`-${formatRM(annualCosts)}`} />
            <ResultRow label="Annual maintenance" value={`-${formatRM(annualMaintenance)}`} />
            <div className="border-t pt-2.5">
              <ResultRow label="Net annual income" value={formatRM(netAnnualIncome)} tone="bronze" />
            </div>
          </div>
        </div>
      </div>
    </CalcCard>
  );
}
