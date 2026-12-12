"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { RotateCcw, Search, SlidersHorizontal } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { cn } from "@/lib/core/utils";

export type AgentFilterValues = {
  q: string;
  state: string;
  listingType: string; // "" | SALE | RENT
  verified: string; // "" | "1"
  sort: string; // "" (name) | listings | newest
};

const LISTING_CHIPS: { label: string; value: string }[] = [
  { label: "All agents", value: "" },
  { label: "For sale", value: "SALE" },
  { label: "For rent", value: "RENT" },
];

function buildQuery(values: AgentFilterValues): string {
  const p = new URLSearchParams();
  if (values.q.trim()) p.set("q", values.q.trim());
  if (values.state) p.set("state", values.state);
  if (values.listingType) p.set("listingType", values.listingType);
  if (values.verified) p.set("verified", values.verified);
  if (values.sort) p.set("sort", values.sort);
  const s = p.toString();
  return s ? `?${s}` : "";
}

export function AgentFilters({
  states,
  values,
  activeCount,
}: {
  states: string[];
  values: AgentFilterValues;
  activeCount: number;
}) {
  const router = useRouter();
  const [q, setQ] = useState(values.q);
  // keep local input in sync when navigation changes the URL
  // (React's documented "adjust state during render" pattern — no effect needed)
  const [prevUrlQ, setPrevUrlQ] = useState(values.q);
  if (prevUrlQ !== values.q) {
    setPrevUrlQ(values.q);
    setQ(values.q);
  }

  const apply = (patch: Partial<AgentFilterValues>) => {
    router.push(`/agents${buildQuery({ ...values, ...patch })}`, { scroll: false });
  };

  const reset = () => router.push("/agents", { scroll: false });

  return (
    <div className="rounded-xl border bg-card p-4 shadow-sm sm:p-5" role="search" aria-label="Filter agents">
      <div className="grid gap-3 lg:grid-cols-[minmax(0,1fr)_180px_auto]">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            apply({ q });
          }}
          className="relative"
        >
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
          <Input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search by agent name, agency or REN number"
            aria-label="Search agents"
            className="pl-9"
          />
        </form>

        <Select value={values.state || "all"} onValueChange={(v) => apply({ state: v === "all" ? "" : v })}>
          <SelectTrigger aria-label="Filter by state" className="w-full">
            <SelectValue placeholder="All states" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All states</SelectItem>
            {states.map((s) => (
              <SelectItem key={s} value={s}>
                {s}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>

        <Select value={values.sort || "name"} onValueChange={(v) => apply({ sort: v === "name" ? "" : v })}>
          <SelectTrigger aria-label="Sort agents" className="w-full lg:w-[180px]">
            <SlidersHorizontal className="size-3.5 text-muted-foreground" aria-hidden="true" />
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="name">Sort: Name A–Z</SelectItem>
            <SelectItem value="listings">Sort: Most listings</SelectItem>
            <SelectItem value="newest">Sort: Newest members</SelectItem>
          </SelectContent>
        </Select>
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-2">
        {LISTING_CHIPS.map((chip) => {
          const active = values.listingType === chip.value;
          return (
            <button
              key={chip.label}
              type="button"
              aria-pressed={active}
              onClick={() => apply({ listingType: chip.value })}
              className={cn(
                "inline-flex h-8 items-center rounded-full border px-3.5 text-[13px] font-medium transition-colors",
                active
                  ? "border-charcoal bg-charcoal text-white"
                  : "border-border bg-transparent text-foreground/70 hover:border-bronze/50 hover:text-foreground"
              )}
            >
              {chip.label}
            </button>
          );
        })}

        <button
          type="button"
          aria-pressed={values.verified === "1"}
          onClick={() => apply({ verified: values.verified === "1" ? "" : "1" })}
          className={cn(
            "inline-flex h-8 items-center gap-1.5 rounded-full border px-3.5 text-[13px] font-medium transition-colors",
            values.verified === "1"
              ? "border-bronze bg-bronze text-white"
              : "border-border bg-transparent text-foreground/70 hover:border-bronze/50 hover:text-foreground"
          )}
        >
          Verified only
        </button>

        {activeCount > 0 && (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={reset}
            className="ml-auto h-8 gap-1.5 text-[13px] text-muted-foreground hover:text-foreground"
          >
            <RotateCcw className="size-3.5" aria-hidden="true" />
            Reset filters
          </Button>
        )}
      </div>
    </div>
  );
}
