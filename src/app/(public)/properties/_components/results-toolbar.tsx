"use client";

import { LayoutGrid, List } from "lucide-react";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { cn } from "@/lib/core/utils";
import { useFilterNav, type FilterValues } from "./filter-nav";
import { SaveSearchButton } from "./save-search-button";

const SORT_OPTIONS: { value: string; label: string }[] = [
  { value: "newest", label: "Newest first" },
  { value: "price_asc", label: "Price: low to high" },
  { value: "price_desc", label: "Price: high to low" },
  { value: "psf_asc", label: "PSF: low to high" },
  { value: "psf_desc", label: "PSF: high to low" },
  { value: "size_desc", label: "Largest built-up first" },
];

export function ResultsToolbar({
  total,
  view,
  values,
  areaName,
}: {
  total: number;
  view: "grid" | "list";
  values: FilterValues;
  /** the chosen area's name (the saved search's suggested name spells it right) */
  areaName?: string;
}) {
  const { update } = useFilterNav(values);

  return (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border bg-card px-4 py-3 shadow-sm">
      <p className="text-sm text-muted-foreground" aria-live="polite">
        <span className="font-semibold text-foreground">{total.toLocaleString("en-MY")}</span>{" "}
        {total === 1 ? "property" : "properties"} found
      </p>

      <div className="flex flex-wrap items-center gap-2">
        <SaveSearchButton values={values} areaName={areaName} />
        <div className="flex overflow-hidden rounded-md border" role="group" aria-label="View mode">
          <button
            type="button"
            aria-label="Grid view"
            aria-pressed={view === "grid"}
            onClick={() => view !== "grid" && update({ view: null }, { keepPage: true })}
            className={cn(
              "flex h-9 w-9 items-center justify-center transition-colors",
              view === "grid" ? "bg-charcoal text-white" : "bg-card text-muted-foreground hover:bg-muted"
            )}
          >
            <LayoutGrid className="h-4 w-4" />
          </button>
          <button
            type="button"
            aria-label="List view"
            aria-pressed={view === "list"}
            onClick={() => view !== "list" && update({ view: "list" }, { keepPage: true })}
            className={cn(
              "flex h-9 w-9 items-center justify-center transition-colors",
              view === "list" ? "bg-charcoal text-white" : "bg-card text-muted-foreground hover:bg-muted"
            )}
          >
            <List className="h-4 w-4" />
          </button>
        </div>

        <Select
          value={values.sort ?? "newest"}
          onValueChange={(v) => update({ sort: v === "newest" ? null : v })}
        >
          <SelectTrigger className="h-9 w-[190px]" aria-label="Sort results">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {SORT_OPTIONS.map((option) => (
              <SelectItem key={option.value} value={option.value}>{option.label}</SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
    </div>
  );
}
