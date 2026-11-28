"use client";

import { useEffect, useState } from "react";
import { Loader2, Plus } from "lucide-react";
import { Command, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";

export type PickerItem = {
  slug: string;
  title: string;
  price: number;
  psf: number | null;
  listingType: string;
  address?: string;
  area?: { name: string; slug: string } | null;
};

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
  const [q, setQ] = useState("");
  const [items, setItems] = useState<PickerItem[]>([]);
  const [loading, setLoading] = useState(false);
  const full = selected.length >= max;

  useEffect(() => {
    const t = setTimeout(async () => {
      setLoading(true);
      try {
        const res = await fetch(`/api/properties?q=${encodeURIComponent(q)}&pageSize=8`);
        const data = (await res.json()) as { items?: PickerItem[] };
        setItems(data.items ?? []);
      } catch {
        setItems([]);
      } finally {
        setLoading(false);
      }
    }, 350);
    return () => clearTimeout(t);
  }, [q]);

  return (
    <Command shouldFilter={false} className="rounded-lg border">
      <CommandInput
        value={q}
        onValueChange={setQ}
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
              const already = selected.includes(item.slug);
              return (
                <CommandItem
                  key={item.slug}
                  value={item.slug}
                  onSelect={() => !already && !full && onAdd(item.slug, item.title)}
                  disabled={already || full}
                  aria-label={already ? `${item.title} already selected` : `Add ${item.title} to comparison`}
                  className="cursor-pointer aria-disabled:opacity-50"
                >
                  <Plus
                    className={already ? "text-muted-foreground" : "text-bronze-dark"}
                    aria-hidden
                  />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium">{item.title}</p>
                    <p className="text-xs text-muted-foreground">
                      {item.area?.name ?? item.address ?? ""}
                      {item.area?.name || item.address ? " · " : ""}
                      RM {Math.round(item.price).toLocaleString("en-MY")}
                      {item.listingType === "RENT" ? "/mo" : ""}
                      {item.psf ? ` · RM ${item.psf}/sqft` : ""}
                      {already ? " · already selected" : ""}
                    </p>
                  </div>
                </CommandItem>
              );
            })}
          </CommandGroup>
        )}
      </CommandList>
      {full && (
        <p className="border-t px-4 py-2 text-xs text-muted-foreground">
          Comparison is limited to {max} properties — remove one to add another.
        </p>
      )}
    </Command>
  );
}
