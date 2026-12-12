"use client";

/** Admin projects manager: search box, status / type filters and the "New project" button. */
import { Plus } from "lucide-react";
import { FilterSelect, labelOptions, valueOptions } from "@/components/admin/filter-select";
import { ToolbarSearch } from "@/components/admin/toolbar-search";
import { Button } from "@/components/ui/button";
import { labelize } from "@/lib/core/format";
import { PROJECT_STATUSES, PROJECT_TYPE_LABELS } from "./projects-types";

const STATUS_OPTIONS = valueOptions(PROJECT_STATUSES, labelize);
const TYPE_OPTIONS = labelOptions(PROJECT_TYPE_LABELS);

export function ProjectsToolbar({
  search,
  onSearchChange,
  statusFilter,
  onStatusFilterChange,
  typeFilter,
  onTypeFilterChange,
  onCreate,
}: {
  search: string;
  onSearchChange: (value: string) => void;
  statusFilter: string;
  onStatusFilterChange: (value: string) => void;
  typeFilter: string;
  onTypeFilterChange: (value: string) => void;
  onCreate: () => void;
}) {
  return (
    <div className="flex flex-col gap-2 border-b p-3 sm:flex-row sm:flex-wrap sm:items-center">
      <ToolbarSearch value={search} onChange={onSearchChange} placeholder="Search name or developer" ariaLabel="Search projects" />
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
        ariaLabel="Filter by type"
        triggerClassName="w-full sm:w-[170px]"
      />
      <Button onClick={onCreate} className="sm:ml-auto">
        <Plus className="h-4 w-4" /> New project
      </Button>
    </div>
  );
}
