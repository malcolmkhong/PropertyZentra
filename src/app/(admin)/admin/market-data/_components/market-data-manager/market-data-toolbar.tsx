"use client";

/** Admin market-data toolbar: scope / scope-value / period filters and the "New market data" button. */
import { Plus } from "lucide-react";
import { FilterSelect, labelOptions } from "@/components/admin/filter-select";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { SCOPE_LABELS } from "./market-data-types";

const SCOPE_OPTIONS = labelOptions(SCOPE_LABELS);

export function MarketDataToolbar({
  scopeFilter,
  onScopeFilterChange,
  scopeValueFilter,
  onScopeValueFilterChange,
  periodFilter,
  onPeriodFilterChange,
  onCreate,
}: {
  scopeFilter: string;
  onScopeFilterChange: (value: string) => void;
  scopeValueFilter: string;
  onScopeValueFilterChange: (value: string) => void;
  periodFilter: string;
  onPeriodFilterChange: (value: string) => void;
  onCreate: () => void;
}) {
  return (
    <div className="flex flex-col gap-2 border-b p-3 sm:flex-row sm:flex-wrap sm:items-center">
      <FilterSelect
        value={scopeFilter}
        onValueChange={onScopeFilterChange}
        allLabel="All scopes"
        options={SCOPE_OPTIONS}
        ariaLabel="Filter by scope"
        triggerClassName="w-full sm:w-[150px]"
      />
      <Input
        value={scopeValueFilter}
        onChange={(e) => onScopeValueFilterChange(e.target.value)}
        placeholder="Scope value, e.g. klcc"
        className="w-full sm:w-[180px]"
        aria-label="Filter by scope value"
      />
      <Input
        value={periodFilter}
        onChange={(e) => onPeriodFilterChange(e.target.value)}
        placeholder="Period, e.g. 2025-06"
        className="w-full sm:w-[150px]"
        aria-label="Filter by period"
      />
      <Button onClick={onCreate} className="sm:ml-auto">
        <Plus className="h-4 w-4" /> New market data
      </Button>
    </div>
  );
}
