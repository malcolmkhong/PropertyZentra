"use client";

/** Bank comparison: filter card (financing type chips, max rate slider, min margin and tenure selects, result count). */
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { cn } from "@/lib/core/utils";
import { SliderField } from "@/components/public/slider-field";
import { MAX_COMPARE, type TypeFilter } from "./bank-types";

export function BankFilters({
  typeFilter,
  onTypeFilterChange,
  maxRate,
  onMaxRateChange,
  minMargin,
  onMinMarginChange,
  minTenure,
  onMinTenureChange,
  shownCount,
  totalCount,
}: {
  typeFilter: TypeFilter;
  onTypeFilterChange: (v: TypeFilter) => void;
  maxRate: number;
  onMaxRateChange: (v: number) => void;
  minMargin: string;
  onMinMarginChange: (v: string) => void;
  minTenure: string;
  onMinTenureChange: (v: string) => void;
  shownCount: number;
  totalCount: number;
}) {
  const typeChips: { value: TypeFilter; label: string }[] = [
    { value: "ALL", label: "All" },
    { value: "CONVENTIONAL", label: "Conventional" },
    { value: "ISLAMIC", label: "Islamic" },
  ];

  return (
    <div className="rounded-lg border bg-card p-4 shadow-sm">
      <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:gap-6">
        <div className="shrink-0">
          <Label className="mb-2 block text-sm text-muted-foreground">Financing type</Label>
          <div className="flex flex-wrap gap-2" role="group" aria-label="Filter by financing type">
            {typeChips.map((c) => (
              <button
                key={c.value}
                type="button"
                onClick={() => onTypeFilterChange(c.value)}
                aria-pressed={typeFilter === c.value}
                className={cn(
                  "min-h-11 rounded-lg border px-3.5 py-2 text-sm font-medium transition-colors sm:min-h-9",
                  typeFilter === c.value
                    ? "border-charcoal bg-charcoal text-white"
                    : "border-border bg-card text-muted-foreground hover:border-bronze hover:text-foreground",
                )}
              >
                {c.label}
              </button>
            ))}
          </div>
        </div>
        <div className="w-full lg:max-w-[240px]">
          <SliderField
            id="bank-max-rate"
            label="Max indicative rate"
            display={`${maxRate.toFixed(2)}%`}
            min={3}
            max={5}
            step={0.05}
            value={maxRate}
            onChange={onMaxRateChange}
          />
        </div>
        <div className="w-[150px]">
          <Label className="mb-2 block text-sm text-muted-foreground">Min margin</Label>
          <Select value={minMargin} onValueChange={onMinMarginChange}>
            <SelectTrigger aria-label="Minimum financing margin" className="min-h-11">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="ANY">Any</SelectItem>
              <SelectItem value="60">60% +</SelectItem>
              <SelectItem value="70">70% +</SelectItem>
              <SelectItem value="80">80% +</SelectItem>
              <SelectItem value="90">90% +</SelectItem>
            </SelectContent>
          </Select>
        </div>
        <div className="w-[150px]">
          <Label className="mb-2 block text-sm text-muted-foreground">Max tenure</Label>
          <Select value={minTenure} onValueChange={onMinTenureChange}>
            <SelectTrigger aria-label="Minimum maximum tenure" className="min-h-11">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="ANY">Any</SelectItem>
              <SelectItem value="20">20 yrs +</SelectItem>
              <SelectItem value="25">25 yrs +</SelectItem>
              <SelectItem value="30">30 yrs +</SelectItem>
              <SelectItem value="35">35 yrs</SelectItem>
            </SelectContent>
          </Select>
        </div>
      </div>
      <p className="mt-3 text-xs text-muted-foreground">
        Showing {shownCount} of {totalCount} active products. Tick up to {MAX_COMPARE} to compare below.
      </p>
    </div>
  );
}
