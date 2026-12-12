"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter, usePathname, useSearchParams } from "next/navigation";
import { RotateCcw, Search } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Button } from "@/components/ui/button";
import { labelize } from "@/lib/core/format";

type ProjectFiltersProps = {
  areas: { slug: string; name: string }[];
  types: string[];
};

/**
 * Client island syncing ?q=, ?type= and ?area= URL params (server-side filtering).
 */
export function ProjectFilters({ areas, types }: ProjectFiltersProps) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const urlQuery = searchParams.get("q") ?? "";
  const type = searchParams.get("type") ?? "";
  const area = searchParams.get("area") ?? "";
  const [searchInput, setSearchInput] = useState(urlQuery);

  // keep the input in sync when the URL changes (back/forward navigation)
  useEffect(() => {
    setSearchInput(urlQuery);
  }, [urlQuery]);

  const pushParams = useCallback(
    (updates: Record<string, string>) => {
      const params = new URLSearchParams(searchParams.toString());
      for (const [key, value] of Object.entries(updates)) {
        if (value) params.set(key, value);
        else params.delete(key);
      }
      const queryString = params.toString();
      router.replace(queryString ? `${pathname}?${queryString}` : pathname, { scroll: false });
    },
    [searchParams, pathname, router]
  );

  // debounced search
  useEffect(() => {
    if (searchInput === urlQuery) return;
    const searchTimer = setTimeout(() => pushParams({ q: searchInput.trim() }), 400);
    return () => clearTimeout(searchTimer);
  }, [searchInput, urlQuery, pushParams]);

  const hasFilters = Boolean(urlQuery || type || area);

  return (
    <div className="flex flex-col gap-3 rounded-lg border bg-card p-4 shadow-sm md:flex-row md:items-center">
      <div className="relative flex-1">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
        <Input
          type="search"
          value={searchInput}
          onChange={(e) => setSearchInput(e.target.value)}
          placeholder="Search buildings or developers"
          aria-label="Search projects"
          className="h-11 pl-9"
        />
      </div>

      <div className="flex flex-col gap-3 sm:flex-row">
        <Select
          value={type || "all"}
          onValueChange={(v) => pushParams({ type: v === "all" ? "" : v })}
        >
          <SelectTrigger className="h-11 w-full sm:w-48" aria-label="Filter by building type">
            <SelectValue placeholder="All types" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All types</SelectItem>
            {types.map((projectType) => (
              <SelectItem key={projectType} value={projectType}>
                {labelize(projectType)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>

        <Select
          value={area || "all"}
          onValueChange={(v) => pushParams({ area: v === "all" ? "" : v })}
        >
          <SelectTrigger className="h-11 w-full sm:w-52" aria-label="Filter by area">
            <SelectValue placeholder="All areas" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All areas</SelectItem>
            {areas.map((areaOption) => (
              <SelectItem key={areaOption.slug} value={areaOption.slug}>
                {areaOption.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>

        {hasFilters && (
          <Button
            variant="outline"
            className="h-11 gap-2"
            onClick={() => router.replace(pathname, { scroll: false })}
          >
            <RotateCcw className="h-4 w-4" aria-hidden />
            Clear
          </Button>
        )}
      </div>
    </div>
  );
}
