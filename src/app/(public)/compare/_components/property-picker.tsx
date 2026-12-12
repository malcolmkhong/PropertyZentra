"use client";

import { useEffect, useState } from "react";
import { Loader2, Plus } from "lucide-react";
import { Command, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { formatRM } from "@/lib/core/format";
import type { PickerItem } from "@/components/property/compare/compare-types";

/**
 * Command-style property search that queries GET /api/properties (debounced)
 * and offers add-to-compare actions.
 */
export function PropertyPicker({
  selected,
  max,
  onAdd,
}: {
  selected: string[];
  max: number;
  onAdd: (slug: string, title: string) => void;
}) {
  const [query, setQuery] = useState("");
  const [items, setItems] = useState<PickerItem[]>([]);
  const [loading, setLoading] = useState(false);
  const isFull = selected.length >= max;

  useEffect(() => {
    const searchTimer = setTimeout(async () => {
      setLoading(true);
      try {
        const res = await fetch(`/api/properties?q=${encodeURIComponent(query)}&pageSize=8`);
        const data = (await res.json()) as { items?: PickerItem[] };
        setItems(data.items ?? []);
      } catch {
        setItems([]);
      } finally {
        setLoading(false);
      }
    }, 350);
    return () => clearTimeout(searchTimer);
  }, [query]);

  return (
    <Command shouldFilter={false} className="rounded-lg border">
      <CommandInput
        value={query}
        onValueChange={setQuery}
        placeholder="Search by title, address or area to add a property..."
        aria-label="Search properties to compare"
      />
      <CommandList className="max-h-72">
        {loading && items.length === 0 ? (
          <p className="flex items-center justify-center gap-2 px-4 py-6 text-center text-sm text-muted-foreground">
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
            Searching listings...
          </p>
        ) : items.length === 0 ? (
          <p className="px-4 py-6 text-center text-sm text-muted-foreground">
            No listings match. Try another keyword.
          </p>
        ) : (
          <CommandGroup>
            {items.map((item) => {
              const isSelected = selected.includes(item.slug);
              return (
                <CommandItem
                  key={item.slug}
                  value={item.slug}
                  onSelect={() => !isSelected && !isFull && onAdd(item.slug, item.title)}
                  disabled={isSelected || isFull}
                  aria-label={isSelected ? `${item.title} already selected` : `Add ${item.title} to comparison`}
                  className="cursor-pointer aria-disabled:opacity-50"
                >
                  <Plus
                    className={isSelected ? "text-muted-foreground" : "text-bronze-dark"}
                    aria-hidden
                  />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium">{item.title}</p>
                    <p className="text-xs text-muted-foreground">
                      {item.area?.name ?? item.address ?? ""}
                      {item.area?.name || item.address ? " · " : ""}
                      {formatRM(item.price)}
                      {item.listingType === "RENT" ? "/mo" : ""}
                      {item.psf ? ` · RM ${item.psf}/sqft` : ""}
                      {isSelected ? " · already selected" : ""}
                    </p>
                  </div>
                </CommandItem>
              );
            })}
          </CommandGroup>
        )}
      </CommandList>
      {isFull && (
        <p className="border-t px-4 py-2 text-xs text-muted-foreground">
          Comparison is limited to {max} properties — remove one to add another.
        </p>
      )}
    </Command>
  );
}
