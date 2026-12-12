"use client";

import { useState } from "react";
import { ChevronLeft, PenLine } from "lucide-react";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";

export type SelectOption = {
  value: string;
  /** primary text shown in the dropdown item (defaults to value) */
  label?: string;
  /** secondary hint rendered under/next to the label, e.g. pricing */
  hint?: string;
};

const CUSTOM_SENTINEL = "__type_custom__";

/**
 * A select whose options come from a known list (models, intervals, retry
 * counts...) with a built-in escape hatch: choosing "Type a custom value…"
 * swaps the dropdown for a small input so a value outside the list can still
 * be entered. Values that are not in the list are shown as "(current)" so a
 * previously-saved custom value never silently disappears.
 */
export function SelectWithCustom({
  value,
  onChange,
  options,
  ariaLabel,
  id,
  className,
  customItemLabel = "Type a custom value…",
  customPlaceholder = "Enter a value",
  selectPlaceholder,
  customInputType = "text",
  disabled = false,
  emptyHint,
}: {
  value: string;
  onChange: (v: string) => void;
  options: SelectOption[];
  ariaLabel?: string;
  id?: string;
  className?: string;
  customItemLabel?: string;
  customPlaceholder?: string;
  /** placeholder shown on the closed select when value is empty (defaults to customPlaceholder) */
  selectPlaceholder?: string;
  customInputType?: "text" | "number";
  disabled?: boolean;
  /** shown when options is empty (the dropdown still offers manual entry) */
  emptyHint?: string;
}) {
  const [customMode, setCustomMode] = useState(false);

  const known = options.find((option) => option.value === value);
  // A saved value that is not in the option list is appended as "(current)"
  // so the Select can display it without losing information.
  const allOptions: SelectOption[] = known
    ? options
    : value
      ? [...options, { value, label: value, hint: "currently saved" }]
      : options;

  if (customMode) {
    return (
      <div className={className}>
        <div className="flex items-center gap-2">
          <Input
            id={id}
            aria-label={ariaLabel}
            type={customInputType}
            value={value}
            autoFocus
            placeholder={customPlaceholder}
            onChange={(e) => onChange(e.target.value)}
            className="font-mono text-xs"
          />
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="h-9 shrink-0 gap-1.5"
            onClick={() => setCustomMode(false)}
            title="Back to the list of preset values"
          >
            <ChevronLeft className="h-3.5 w-3.5" /> Presets
          </Button>
        </div>
        <p className="mt-1 text-xs text-muted-foreground">Custom value — press “Presets” to go back to the known options.</p>
      </div>
    );
  }

  return (
    <div className={className}>
      <Select
        value={value || undefined}
        onValueChange={(selected) => {
          if (selected === CUSTOM_SENTINEL) {
            onChange("");
            setCustomMode(true);
          } else {
            onChange(selected);
          }
        }}
        disabled={disabled}
      >
        <SelectTrigger id={id} aria-label={ariaLabel} className="w-full">
          <SelectValue placeholder={selectPlaceholder ?? customPlaceholder} />
        </SelectTrigger>
        <SelectContent className="max-h-72">
          {allOptions.length === 0 && emptyHint && (
            <div className="px-3 py-2 text-xs text-muted-foreground">{emptyHint}</div>
          )}
          {allOptions.map((option) => (
            <SelectItem key={option.value} value={option.value}>
              <span className="flex flex-col">
                <span className="font-mono text-xs">{option.label ?? option.value}</span>
                {option.hint && <span className="text-[11px] text-muted-foreground">{option.hint}</span>}
              </span>
            </SelectItem>
          ))}
          <SelectItem value={CUSTOM_SENTINEL}>
            <span className="flex items-center gap-1.5 text-xs">
              <PenLine className="h-3 w-3" /> {customItemLabel}
            </span>
          </SelectItem>
        </SelectContent>
      </Select>
    </div>
  );
}
