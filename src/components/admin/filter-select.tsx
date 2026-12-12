"use client";

/** List-filter dropdown: an "ALL" entry followed by the given options (admin toolbars). */
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ALL_FILTER } from "@/lib/core/format";

export type FilterOption = { value: string; label: string };

/** Options from a value → label map, in map order. */
export function labelOptions(labels: Record<string, string>): FilterOption[] {
  return Object.entries(labels).map(([value, label]) => ({ value, label }));
}

/** Options from raw values, labelled by `label` (defaults to the value itself). */
export function valueOptions(values: readonly string[], label: (value: string) => string = (value) => value): FilterOption[] {
  return values.map((value) => ({ value, label: label(value) }));
}

export function FilterSelect({
  value,
  onValueChange,
  allLabel,
  options,
  ariaLabel,
  triggerClassName,
  disabled,
}: {
  value: string;
  onValueChange: (value: string) => void;
  /** Label of the leading `ALL` entry, e.g. "All statuses". */
  allLabel: string;
  options: FilterOption[];
  ariaLabel: string;
  triggerClassName?: string;
  disabled?: boolean;
}) {
  return (
    <Select value={value} onValueChange={onValueChange} disabled={disabled}>
      <SelectTrigger className={triggerClassName} aria-label={ariaLabel}>
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        <SelectItem value={ALL_FILTER}>{allLabel}</SelectItem>
        {options.map((option) => (
          <SelectItem key={option.value} value={option.value}>{option.label}</SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
