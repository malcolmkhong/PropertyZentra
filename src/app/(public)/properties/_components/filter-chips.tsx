"use client";

import { X } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { PROPERTY_TYPE_LABELS, TENURE_LABELS, labelize } from "@/lib/format";
import { useFilterNav, type FilterValues } from "./filter-nav";
import type { AreaOption } from "./filter-panel";

const FILTER_KEYS = [
  "q",
  "area",
  "state",
  "type",
  "listingType",
  "minPrice",
  "maxPrice",
  "beds",
  "baths",
  "tenure",
  "furnish",
  "condition",
  "parking",
  "minBuiltUp",
  "maxBuiltUp",
  "featured",
  "reduced",
] as const;

const rmCompact = (v: string) => {
  const n = Number(v);
  if (!Number.isFinite(n)) return v;
  return `RM ${n.toLocaleString("en-MY", { notation: "compact", maximumFractionDigits: 1 })}`;
};

export function FilterChips({ values, areas }: { values: FilterValues; areas: AreaOption[] }) {
  const { update } = useFilterNav(values);

  const clearAll = () => {
    const patch: Record<string, null> = {};
    for (const k of FILTER_KEYS) patch[k] = null;
    update(patch);
  };

  const chips: { key: string; label: string }[] = [];
  const push = (key: string, label?: string) => chips.push({ key, label: label ?? values[key] ?? "" });

  if (values.q) push("q", `Search: "${values.q}"`);
  if (values.area) {
    const area = areas.find((a) => a.slug === values.area);
    push("area", area ? area.name : values.area);
  }
  if (values.state) push("state");
  if (values.type) push("type", PROPERTY_TYPE_LABELS[values.type] ?? labelize(values.type));
  if (values.listingType) push("listingType", values.listingType === "SALE" ? "For sale" : "For rent");
  if (values.minPrice) push("minPrice", `Min ${rmCompact(values.minPrice)}`);
  if (values.maxPrice) push("maxPrice", `Max ${rmCompact(values.maxPrice)}`);
  if (values.beds) push("beds", `${values.beds}+ beds`);
  if (values.baths) push("baths", `${values.baths}+ baths`);
  if (values.tenure) push("tenure", TENURE_LABELS[values.tenure] ?? labelize(values.tenure));
  if (values.furnish) push("furnish", labelize(values.furnish));
  if (values.condition) push("condition", labelize(values.condition));
  if (values.parking) push("parking", `${values.parking}+ car parks`);
  if (values.minBuiltUp) push("minBuiltUp", `Min ${values.minBuiltUp} sqft`);
  if (values.maxBuiltUp) push("maxBuiltUp", `Max ${values.maxBuiltUp} sqft`);
  if (values.featured === "1") push("featured", "Featured only");
  if (values.reduced === "1") push("reduced", "Price reduced");

  if (chips.length === 0) return null;

  return (
    <div className="flex flex-wrap items-center gap-2">
      {chips.map((c) => (
        <Badge key={c.key} variant="outline" className="gap-0.5 bg-card py-1 pr-0.5 pl-2.5 text-xs font-normal">
          {c.label}
          <button
            type="button"
            aria-label={`Remove filter: ${c.label}`}
            onClick={() => update({ [c.key]: null })}
            className="flex h-6 w-6 items-center justify-center rounded-full transition-colors hover:bg-muted"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </Badge>
      ))}
      {chips.length >= 2 && (
        <button
          type="button"
          onClick={clearAll}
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
      onClick={() => {
        const patch: Record<string, null> = {};
        for (const k of FILTER_KEYS) patch[k] = null;
        update(patch);
      }}
    >
      Clear filters
    </Button>
  );
}
