"use client";

import { useState } from "react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { formatRM } from "@/lib/core/format";
import { loanStampDuty, motStampDuty, spaLegalFees } from "@/components/finance/loan-math";
import { SliderField } from "@/components/public/slider-field";

/** Stamp duty and legal fee estimator for a Malaysian subsale acquisition. */
export default function StampLegal() {
  const [price, setPrice] = useState(650000);
  const [margin, setMargin] = useState(90);

  const loanAmount = Math.max(price * (margin / 100), 0);
  const mot = motStampDuty(price);
  const loanStamp = loanStampDuty(loanAmount);
  const legal = spaLegalFees(price);
  const agency = price * 0.02;
  const total = mot + loanStamp + legal + agency;

  const rows: { label: string; basis: string; value: number }[] = [
    { label: "MOT stamp duty (instrument of transfer)", basis: "1% first RM100k, 2% RM100k-500k, 3% RM500k-1m, 4% above RM1m", value: mot },
    { label: "Loan agreement stamp duty", basis: `0.5% of loan (${margin}% margin)`, value: loanStamp },
    { label: "SPA legal fees", basis: "1% first RM500k, 0.8% RM500k-2m, 0.6% above RM2m", value: legal },
    { label: "Agency fee", basis: "2% of property price", value: agency },
  ];

  return (
    <div className="rounded-lg border bg-card p-4 shadow-sm sm:p-6">
      <div className="grid gap-6 lg:grid-cols-2">
        <div className="space-y-5">
          <div>
            <Label htmlFor="stamp-price" className="text-sm text-muted-foreground">
              Property price
            </Label>
            <div className="relative mt-2">
              <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-sm text-muted-foreground">
                RM
              </span>
              <Input
                id="stamp-price"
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
            id="stamp-margin"
            label="Financing margin"
            display={`${margin}%`}
            min={50}
            max={100}
            step={5}
            value={margin}
            onChange={setMargin}
          />
          <div className="rounded-lg bg-muted p-3">
            <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Estimated loan amount</p>
            <p className="mt-1.5 text-lg font-semibold tabular-nums">{formatRM(loanAmount)}</p>
          </div>
        </div>

        <div className="overflow-x-auto rounded-lg border">
          <Table>
            <TableHeader>
              <TableRow className="hover:bg-transparent">
                <TableHead>Cost item</TableHead>
                <TableHead className="w-[40%]">Basis</TableHead>
                <TableHead className="text-right">Amount</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((r) => (
                <TableRow key={r.label}>
                  <TableCell className="font-medium">{r.label}</TableCell>
                  <TableCell className="text-xs text-muted-foreground">{r.basis}</TableCell>
                  <TableCell className="text-right tabular-nums">{formatRM(r.value)}</TableCell>
                </TableRow>
              ))}
              <TableRow className="bg-bronze-50 hover:bg-bronze-50">
                <TableCell colSpan={2} className="font-semibold text-bronze-dark">
                  Total estimated acquisition cost
                </TableCell>
                <TableCell className="text-right font-semibold tabular-nums text-bronze-dark">
                  {formatRM(total)}
                </TableCell>
              </TableRow>
            </TableBody>
          </Table>
        </div>
      </div>

      <div className="mt-4 space-y-1 border-t pt-4">
        <p className="text-xs text-muted-foreground">
          Assumes a subsale transaction with MOT stamp duty on the tiered Schedule (1st Schedule to the Stamp Act 1949),
          0.5% loan agreement duty, Bar Council-style legal fee scale (negotiable in practice) and a 2% agency fee.
          Loan legal fees and bank valuation fees are excluded.
        </p>
        <p className="text-xs font-medium text-bronze-dark">For indication only — confirm with your lawyer and LHDN stamp duty calculator.</p>
      </div>
    </div>
  );
}
