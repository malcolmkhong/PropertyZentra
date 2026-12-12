"use client";

/** Admin areas manager: search box, state filter and the "New area" button. */
import { Plus } from "lucide-react";
import { FilterSelect, valueOptions } from "@/components/admin/filter-select";
import { ToolbarSearch } from "@/components/admin/toolbar-search";
import { Button } from "@/components/ui/button";

export function AreasToolbar({
  search,
  onSearchChange,
  stateFilter,
  onStateFilterChange,
  states,
  onCreate,
}: {
  search: string;
  onSearchChange: (value: string) => void;
  stateFilter: string;
  onStateFilterChange: (value: string) => void;
  states: string[];
  onCreate: () => void;
}) {
  return (
    <div className="flex flex-col gap-2 border-b p-3 sm:flex-row sm:flex-wrap sm:items-center">
      <ToolbarSearch value={search} onChange={onSearchChange} placeholder="Search name, slug or city" ariaLabel="Search areas" />
      <FilterSelect
        value={stateFilter}
        onValueChange={onStateFilterChange}
        allLabel="All states"
        options={valueOptions(states)}
        ariaLabel="Filter by state"
        triggerClassName="w-full sm:w-[170px]"
      />
      <Button onClick={onCreate} className="sm:ml-auto">
        <Plus className="h-4 w-4" /> New area
      </Button>
    </div>
  );
}
