"use client";

/** Admin blog manager: search box, status / category filters, post count and the "New post" button. */
import { Loader2, Plus } from "lucide-react";
import { FilterSelect, valueOptions } from "@/components/admin/filter-select";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { labelize } from "@/lib/core/format";
import { STATUSES } from "./blog-types";

const STATUS_OPTIONS = valueOptions(STATUSES, labelize);

export function BlogToolbar({
  search,
  onSearchChange,
  status,
  onStatusChange,
  category,
  onCategoryChange,
  categories,
  total,
  loading,
  onNew,
}: {
  search: string;
  onSearchChange: (value: string) => void;
  status: string;
  onStatusChange: (value: string) => void;
  category: string;
  onCategoryChange: (value: string) => void;
  categories: string[];
  total: number;
  loading: boolean;
  onNew: () => void;
}) {
  return (
    <div className="flex flex-col gap-2 md:flex-row md:items-center">
      <Input
        value={search}
        onChange={(e) => onSearchChange(e.target.value)}
        placeholder="Search title, slug or author"
        className="h-9 w-full md:w-64"
        aria-label="Search posts"
      />
      <FilterSelect
        value={status}
        onValueChange={onStatusChange}
        allLabel="All statuses"
        options={STATUS_OPTIONS}
        ariaLabel="Filter by status"
        triggerClassName="h-9 w-full md:w-44"
      />
      <FilterSelect
        value={category}
        onValueChange={onCategoryChange}
        allLabel="All categories"
        options={valueOptions(categories)}
        ariaLabel="Filter by category"
        triggerClassName="h-9 w-full md:w-56"
      />
      <div className="flex items-center gap-2 md:ml-auto">
        <span className="hidden text-xs text-muted-foreground sm:inline">
          {total} post{total === 1 ? "" : "s"}
          {loading && <Loader2 className="ml-1.5 inline h-3 w-3 animate-spin" />}
        </span>
        <Button onClick={onNew} className="h-9">
          <Plus className="h-4 w-4" /> New post
        </Button>
      </div>
    </div>
  );
}
