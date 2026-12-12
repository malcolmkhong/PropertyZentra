"use client";

import { useEffect, useState } from "react";
import { useRouter, usePathname, useSearchParams } from "next/navigation";
import { Search } from "lucide-react";
import { Input } from "@/components/ui/input";

/**
 * Debounced search input that syncs the ?q= URL param (server-side filtering).
 */
export function AreaSearchInput({ placeholder = "Search areas, cities or states" }: { placeholder?: string }) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const urlQuery = searchParams.get("q") ?? "";
  const [searchInput, setSearchInput] = useState(urlQuery);

  // keep local value in sync when the URL changes (e.g. back button)
  useEffect(() => {
    setSearchInput(urlQuery);
  }, [urlQuery]);

  // debounce-push ?q= updates
  useEffect(() => {
    if (searchInput === urlQuery) return;
    const searchTimer = setTimeout(() => {
      const params = new URLSearchParams(searchParams.toString());
      if (searchInput.trim()) params.set("q", searchInput.trim());
      else params.delete("q");
      const queryString = params.toString();
      router.replace(queryString ? `${pathname}?${queryString}` : pathname, { scroll: false });
    }, 400);
    return () => clearTimeout(searchTimer);
  }, [searchInput, urlQuery, searchParams, pathname, router]);

  return (
    <div className="relative w-full lg:max-w-sm">
      <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
      <Input
        type="search"
        value={searchInput}
        onChange={(e) => setSearchInput(e.target.value)}
        placeholder={placeholder}
        aria-label="Search areas"
        className="h-11 pl-9"
      />
    </div>
  );
}
