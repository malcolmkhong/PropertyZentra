"use client";

import { useEffect, useRef, useState } from "react";
import { Search } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { PROPERTY_TYPE_LABELS, TENURE_LABELS, labelize } from "@/lib/format";
import { cn } from "@/lib/utils";
import { useFilterNav, type FilterValues } from "./filter-nav";

export type AreaOption = { slug: string; name: string; state: string };

const FURNISH_OPTIONS = ["FULLY_FURNISHED", "PARTLY_FURNISHED", "UNFURNISHED"];
const CONDITION_OPTIONS = ["NEW", "RENOVATED", "WELL_MAINTAINED", "NEEDS_REFURBISHMENT", "ORIGINAL"];

/** Radix Select forbids empty item values — sentinel for the "Any" option. */
const ALL = "__all__";
const SELECT_TRIGGER = "h-10 w-full";

const selectValue = (v: string | undefined) => (v ? v : ALL);
const selectCommit = (v: string) => (v === ALL ? null : v);

/** Debounced text/number input that commits to the URL after typing pauses. */
function DebouncedInput({
  value,
  onCommit,
  placeholder,
  ariaLabel,
  type = "text",
  className,
}: {
  value: string | undefined;
  onCommit: (v: string) => void;
  placeholder?: string;
  ariaLabel: string;
  type?: "text" | "number";
  className?: string;
}) {
  const [inner, setInner] = useState(value ?? "");
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Re-sync when the server round-trip changes the canonical value
  // (setState-during-render pattern per React docs).
  const [lastServerValue, setLastServerValue] = useState(value ?? "");
  if ((value ?? "") !== lastServerValue) {
    setLastServerValue(value ?? "");
    setInner(value ?? "");
  }

  useEffect(() => {
    return () => {
      if (timer.current) clearTimeout(timer.current);
    };
  }, []);

  const handle = (v: string) => {
    setInner(v);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => onCommit(v), 450);
  };

  return (
    <Input
      type={type}
      inputMode={type === "number" ? "numeric" : undefined}
      value={inner}
      onChange={(e) => handle(e.target.value)}
      placeholder={placeholder}
      aria-label={ariaLabel}
      className={cn("h-10 bg-background", className)}
    />
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="space-y-1.5">
      <Label className="text-xs font-medium text-muted-foreground">{label}</Label>
      {children}
    </div>
  );
}

export function FilterPanel({
  areas,
  states,
  values,
}: {
  areas: AreaOption[];
  states: string[];
  values: FilterValues;
}) {
  const { update } = useFilterNav(values);
  const areaBySlug = new Map(areas.map((a) => [a.slug, a]));

  const onStateChange = (raw: string) => {
    const state = selectCommit(raw);
    // Keep the selected area only if it belongs to the newly selected state.
    const currentArea = values.area ? areaBySlug.get(values.area) : undefined;
    const keepArea = !state || (currentArea != null && currentArea.state === state);
    update({ state, area: keepArea ? values.area ?? null : null });
  };

  const clearAll = () => {
    update({
      q: null,
      area: null,
      state: null,
      type: null,
      listingType: null,
      minPrice: null,
      maxPrice: null,
      beds: null,
      baths: null,
      tenure: null,
      furnish: null,
      condition: null,
      parking: null,
      minBuiltUp: null,
      maxBuiltUp: null,
      featured: null,
      reduced: null,
    });
  };

  const areasByState = states.map((state) => ({
    state,
    items: areas.filter((a) => a.state === state),
  }));

  return (
    <div className="space-y-6">
      <Field label="Keyword">
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <DebouncedInput
            value={values.q}
            onCommit={(v) => update({ q: v || null })}
            placeholder="Title, address, area..."
            ariaLabel="Search properties"
            className="pl-9"
          />
        </div>
      </Field>

      <Field label="State">
        <Select value={selectValue(values.state)} onValueChange={onStateChange}>
          <SelectTrigger className={SELECT_TRIGGER} aria-label="State">
            <SelectValue placeholder="All states" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={ALL}>All states</SelectItem>
            {states.map((s) => (
              <SelectItem key={s} value={s}>{s}</SelectItem>
            ))}
          </SelectContent>
        </Select>
      </Field>

      <Field label="Area">
        <Select value={selectValue(values.area)} onValueChange={(v) => update({ area: selectCommit(v) })}>
          <SelectTrigger className={SELECT_TRIGGER} aria-label="Area">
            <SelectValue placeholder="All areas" />
          </SelectTrigger>
          <SelectContent className="max-h-72">
            <SelectItem value={ALL}>All areas</SelectItem>
            {areasByState.map((g) => (
              <SelectGroup key={g.state}>
                <SelectLabel>{g.state}</SelectLabel>
                {g.items.map((a) => (
                  <SelectItem key={a.slug} value={a.slug}>{a.name}</SelectItem>
                ))}
              </SelectGroup>
            ))}
          </SelectContent>
        </Select>
      </Field>

      <Field label="Property type">
        <Select value={selectValue(values.type)} onValueChange={(v) => update({ type: selectCommit(v) })}>
          <SelectTrigger className={SELECT_TRIGGER} aria-label="Property type">
            <SelectValue placeholder="Any type" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={ALL}>Any type</SelectItem>
            {Object.entries(PROPERTY_TYPE_LABELS).map(([code, label]) => (
              <SelectItem key={code} value={code}>{label}</SelectItem>
            ))}
          </SelectContent>
        </Select>
      </Field>

      <Field label="Listing type">
        <Select
          value={selectValue(values.listingType)}
          onValueChange={(v) => update({ listingType: selectCommit(v) })}
        >
          <SelectTrigger className={SELECT_TRIGGER} aria-label="Listing type">
            <SelectValue placeholder="Buy or rent" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={ALL}>Buy or rent</SelectItem>
            <SelectItem value="SALE">For sale</SelectItem>
            <SelectItem value="RENT">For rent</SelectItem>
          </SelectContent>
        </Select>
      </Field>

      <Field label="Price range (RM)">
        <div className="flex items-center gap-2">
          <DebouncedInput
            type="number"
            value={values.minPrice}
            onCommit={(v) => update({ minPrice: v || null })}
            placeholder="Min"
            ariaLabel="Minimum price"
          />
          <span className="text-xs text-muted-foreground">to</span>
          <DebouncedInput
            type="number"
            value={values.maxPrice}
            onCommit={(v) => update({ maxPrice: v || null })}
            placeholder="Max"
            ariaLabel="Maximum price"
          />
        </div>
      </Field>

      <div className="grid grid-cols-2 gap-3">
        <Field label="Bedrooms">
          <Select value={selectValue(values.beds)} onValueChange={(v) => update({ beds: selectCommit(v) })}>
            <SelectTrigger className={SELECT_TRIGGER} aria-label="Bedrooms">
              <SelectValue placeholder="Any" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={ALL}>Any</SelectItem>
              <SelectItem value="1">1+</SelectItem>
              <SelectItem value="2">2+</SelectItem>
              <SelectItem value="3">3+</SelectItem>
              <SelectItem value="4">4+</SelectItem>
            </SelectContent>
          </Select>
        </Field>
        <Field label="Bathrooms">
          <Select value={selectValue(values.baths)} onValueChange={(v) => update({ baths: selectCommit(v) })}>
            <SelectTrigger className={SELECT_TRIGGER} aria-label="Bathrooms">
              <SelectValue placeholder="Any" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={ALL}>Any</SelectItem>
              <SelectItem value="1">1+</SelectItem>
              <SelectItem value="2">2+</SelectItem>
              <SelectItem value="3">3+</SelectItem>
              <SelectItem value="4">4+</SelectItem>
            </SelectContent>
          </Select>
        </Field>
      </div>

      <div className="grid grid-cols-2 gap-3">
        <Field label="Tenure">
          <Select value={selectValue(values.tenure)} onValueChange={(v) => update({ tenure: selectCommit(v) })}>
            <SelectTrigger className={SELECT_TRIGGER} aria-label="Tenure">
              <SelectValue placeholder="Any" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={ALL}>Any</SelectItem>
              {Object.entries(TENURE_LABELS).map(([code, label]) => (
                <SelectItem key={code} value={code}>{label}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Field>
        <Field label="Car parks">
          <Select value={selectValue(values.parking)} onValueChange={(v) => update({ parking: selectCommit(v) })}>
            <SelectTrigger className={SELECT_TRIGGER} aria-label="Minimum car parks">
              <SelectValue placeholder="Any" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={ALL}>Any</SelectItem>
              <SelectItem value="1">1+</SelectItem>
              <SelectItem value="2">2+</SelectItem>
              <SelectItem value="3">3+</SelectItem>
            </SelectContent>
          </Select>
        </Field>
      </div>

      <Field label="Furnishing">
        <Select value={selectValue(values.furnish)} onValueChange={(v) => update({ furnish: selectCommit(v) })}>
          <SelectTrigger className={SELECT_TRIGGER} aria-label="Furnishing">
            <SelectValue placeholder="Any" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={ALL}>Any</SelectItem>
            {FURNISH_OPTIONS.map((c) => (
              <SelectItem key={c} value={c}>{labelize(c)}</SelectItem>
            ))}
          </SelectContent>
        </Select>
      </Field>

      <Field label="Condition">
        <Select value={selectValue(values.condition)} onValueChange={(v) => update({ condition: selectCommit(v) })}>
          <SelectTrigger className={SELECT_TRIGGER} aria-label="Condition">
            <SelectValue placeholder="Any" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={ALL}>Any</SelectItem>
            {CONDITION_OPTIONS.map((c) => (
              <SelectItem key={c} value={c}>{labelize(c)}</SelectItem>
            ))}
          </SelectContent>
        </Select>
      </Field>

      <Field label="Min built-up (sqft)">
        <DebouncedInput
          type="number"
          value={values.minBuiltUp}
          onCommit={(v) => update({ minBuiltUp: v || null })}
          placeholder="e.g. 1000"
          ariaLabel="Minimum built-up size"
        />
      </Field>

      <div className="space-y-2.5 border-t pt-4">
        <label className="flex cursor-pointer items-center gap-2.5 text-sm">
          <Checkbox
            checked={values.featured === "1"}
            onCheckedChange={(v) => update({ featured: v ? "1" : null })}
            aria-label="Featured listings only"
          />
          Featured listings only
        </label>
        <label className="flex cursor-pointer items-center gap-2.5 text-sm">
          <Checkbox
            checked={values.reduced === "1"}
            onCheckedChange={(v) => update({ reduced: v ? "1" : null })}
            aria-label="Reduced prices only"
          />
          Price reduced only
        </label>
      </div>

      <Button variant="outline" className="w-full" onClick={clearAll}>
        Reset all filters
      </Button>
    </div>
  );
}
