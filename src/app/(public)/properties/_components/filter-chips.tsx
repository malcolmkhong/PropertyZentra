"use client";

import { X } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { PROPERTY_TYPE_LABELS, TENURE_LABELS, labelize } from "@/lib/core/format";
import { useFilterNav, type FilterValues } from "./filter-nav";
import type { AreaOption } from "./filter-panel";
import { clearFiltersPatch } from "./filter-keys";

/** Price param as compact ringgit ("RM 1.2M"); non-numeric text is shown as typed. */
function compactPriceLabel(value: string): string {
  const amount = Number(value);
  if (!Number.isFinite(amount)) return value;
  return `RM ${amount.toLocaleString("en-MY", { notation: "compact", maximumFractionDigits: 1 })}`;
}

export function FilterChips({ values, areas }: { values: FilterValues; areas: AreaOption[] }) {
  const { update } = useFilterNav(values);

  const chips: { key: string; label: string }[] = [];
  const addChip = (key: string, label?: string) => chips.push({ key, label: label ?? values[key] ?? "" });

  if (values.q) addChip("q", `Search: "${values.q}"`);
  if (values.area) {
    const selectedArea = areas.find((area) => area.slug === values.area);
    addChip("area", selectedArea ? selectedArea.name : values.area);
  }
  if (values.state) addChip("state");
  if (values.agent) addChip("agent", "Agent selected");
  if (values.status) addChip("status", `Status: ${values.status.split(",").map((status) => labelize(status)).join(", ")}`);
  if (values.project) addChip("project", "Project selected");
  if (values.type) addChip("type", PROPERTY_TYPE_LABELS[values.type] ?? labelize(values.type));
  if (values.listingType) addChip("listingType", values.listingType === "SALE" ? "For sale" : "For rent");
  if (values.minPrice) addChip("minPrice", `Min ${compactPriceLabel(values.minPrice)}`);
  if (values.maxPrice) addChip("maxPrice", `Max ${compactPriceLabel(values.maxPrice)}`);
  if (values.beds) addChip("beds", `${values.beds}+ beds`);
  if (values.baths) addChip("baths", `${values.baths}+ baths`);
  if (values.tenure) addChip("tenure", TENURE_LABELS[values.tenure] ?? labelize(values.tenure));
  if (values.furnish) addChip("furnish", labelize(values.furnish));
  if (values.condition) addChip("condition", labelize(values.condition));
  if (values.parking) addChip("parking", `${values.parking}+ car parks`);
  if (values.minBuiltUp) addChip("minBuiltUp", `Min ${values.minBuiltUp} sqft`);
  if (values.maxBuiltUp) addChip("maxBuiltUp", `Max ${values.maxBuiltUp} sqft`);
  if (values.featured === "1") addChip("featured", "Featured only");
  if (values.reduced === "1") addChip("reduced", "Price reduced");

  if (chips.length === 0) return null;

  return (
    <div className="flex flex-wrap items-center gap-2">
      {chips.map((chip) => (
        <Badge key={chip.key} variant="outline" className="gap-0.5 bg-card py-1 pr-0.5 pl-2.5 text-xs font-normal">
          {chip.label}
          <button
            type="button"
            aria-label={`Remove filter: ${chip.label}`}
            onClick={() => update({ [chip.key]: null })}
            className="flex h-6 w-6 items-center justify-center rounded-full transition-colors hover:bg-muted"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </Badge>
      ))}
      {chips.length >= 2 && (
        <button
          type="button"
          onClick={() => update(clearFiltersPatch())}
          className="text-xs font-medium text-bronze-dark underline-offset-2 hover:underline"
        >
          Clear all
        </button>
      )}
    </div>
  );
}

export function ClearFiltersButton({ values }: { values: FilterValues }) {
  const { update } = useFilterNav(values);
  return (
    <Button
      variant="outline"
      onClick={() => update(clearFiltersPatch())}
    >
      Clear filters
    </Button>
  );
}
