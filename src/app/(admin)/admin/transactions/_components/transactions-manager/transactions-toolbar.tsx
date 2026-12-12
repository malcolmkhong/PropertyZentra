"use client";

/** Admin transactions toolbar: area / property-type filters, date range and the "New transaction" button. */
import { Plus } from "lucide-react";
import { FilterSelect, labelOptions } from "@/components/admin/filter-select";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { PROPERTY_TYPE_LABELS } from "@/lib/core/format";
import type { AreaOption } from "./transactions-types";

const TYPE_OPTIONS = labelOptions(PROPERTY_TYPE_LABELS);

export function TransactionsToolbar({
  areas,
  areaFilter,
  onAreaFilterChange,
  typeFilter,
  onTypeFilterChange,
  fromFilter,
  onFromFilterChange,
  toFilter,
  onToFilterChange,
  onCreate,
}: {
  areas: AreaOption[];
  areaFilter: string;
  onAreaFilterChange: (value: string) => void;
  typeFilter: string;
  onTypeFilterChange: (value: string) => void;
  fromFilter: string;
  onFromFilterChange: (value: string) => void;
  toFilter: string;
  onToFilterChange: (value: string) => void;
  onCreate: () => void;
}) {
  return (
    <div className="flex flex-col gap-2 border-b p-3 sm:flex-row sm:flex-wrap sm:items-center">
      <FilterSelect
        value={areaFilter}
        onValueChange={onAreaFilterChange}
        allLabel="All areas"
        options={areas.map((area) => ({ value: area.id, label: area.name }))}
        ariaLabel="Filter by area"
        triggerClassName="w-full sm:w-[170px]"
      />
      <FilterSelect
        value={typeFilter}
        onValueChange={onTypeFilterChange}
        allLabel="All types"
        options={TYPE_OPTIONS}
        ariaLabel="Filter by property type"
        triggerClassName="w-full sm:w-[170px]"
      />
      <div className="flex items-center gap-2">
        <div className="flex flex-col gap-1">
          <Label className="text-[10px] text-muted-foreground">From</Label>
          <Input
            type="date"
            value={fromFilter}
            onChange={(e) => onFromFilterChange(e.target.value)}
            className="w-full sm:w-[150px]"
            aria-label="Transactions from date"
          />
        </div>
        <div className="flex flex-col gap-1">
          <Label className="text-[10px] text-muted-foreground">To</Label>
          <Input
            type="date"
            value={toFilter}
            onChange={(e) => onToFilterChange(e.target.value)}
            className="w-full sm:w-[150px]"
            aria-label="Transactions to date"
          />
        </div>
      </div>
      <Button onClick={onCreate} className="sm:ml-auto">
        <Plus className="h-4 w-4" /> New transaction
      </Button>
    </div>
  );
}
