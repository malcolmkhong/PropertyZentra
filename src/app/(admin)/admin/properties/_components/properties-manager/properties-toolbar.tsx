"use client";

/** Admin properties toolbar: search box, status / type / listing-type filters and the "New property" button. */
import { Plus } from "lucide-react";
import { FilterSelect, labelOptions, valueOptions } from "@/components/admin/filter-select";
import { ToolbarSearch } from "@/components/admin/toolbar-search";
import { Button } from "@/components/ui/button";
import { labelize, PROPERTY_TYPE_LABELS, STATUS_LABELS } from "@/lib/core/format";
import { LISTING_TYPE_LABELS } from "./properties-types";

const STATUS_OPTIONS = valueOptions(
  ["ACTIVE", "PENDING", "REJECTED", "SOLD", "RENTED", "INACTIVE"],
  (status) => STATUS_LABELS[status] ?? labelize(status)
);
const TYPE_OPTIONS = labelOptions(PROPERTY_TYPE_LABELS);
const LISTING_TYPE_OPTIONS = labelOptions(LISTING_TYPE_LABELS);

export function PropertiesToolbar({
  search,
  onSearchChange,
  statusFilter,
  onStatusFilterChange,
  typeFilter,
  onTypeFilterChange,
  listingTypeFilter,
  onListingTypeFilterChange,
  onCreate,
}: {
  search: string;
  onSearchChange: (value: string) => void;
  statusFilter: string;
  onStatusFilterChange: (value: string) => void;
  typeFilter: string;
  onTypeFilterChange: (value: string) => void;
  listingTypeFilter: string;
  onListingTypeFilterChange: (value: string) => void;
  onCreate: () => void;
}) {
  return (
    <div className="flex flex-col gap-2 border-b p-3 sm:flex-row sm:flex-wrap sm:items-center">
      <ToolbarSearch value={search} onChange={onSearchChange} placeholder="Search title or address" ariaLabel="Search properties" />
      <FilterSelect
        value={statusFilter}
        onValueChange={onStatusFilterChange}
        allLabel="All statuses"
        options={STATUS_OPTIONS}
        ariaLabel="Filter by status"
        triggerClassName="w-full sm:w-[150px]"
      />
      <FilterSelect
        value={typeFilter}
        onValueChange={onTypeFilterChange}
        allLabel="All types"
        options={TYPE_OPTIONS}
        ariaLabel="Filter by property type"
        triggerClassName="w-full sm:w-[170px]"
      />
      <FilterSelect
        value={listingTypeFilter}
        onValueChange={onListingTypeFilterChange}
        allLabel="Sale & rent"
        options={LISTING_TYPE_OPTIONS}
        ariaLabel="Filter by listing type"
        triggerClassName="w-full sm:w-[130px]"
      />
      <Button onClick={onCreate} className="sm:ml-auto">
        <Plus className="h-4 w-4" /> New property
      </Button>
    </div>
  );
}
