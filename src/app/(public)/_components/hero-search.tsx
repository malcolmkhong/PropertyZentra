"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { PROPERTY_TYPE_LABELS } from "@/lib/core/format";

export type HeroAreaOption = {
  slug: string;
  name: string;
  state: string;
};

/**
 * Homepage hero search: location + property type + keyword, routes to /properties.
 */
export function HeroSearchBar({ areas }: { areas: HeroAreaOption[] }) {
  const router = useRouter();
  const [area, setArea] = useState("all");
  const [type, setType] = useState("all");
  const [keyword, setKeyword] = useState("");

  const onSubmit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const params = new URLSearchParams();
    if (area && area !== "all") params.set("area", area);
    if (type && type !== "all") params.set("type", type);
    if (keyword.trim()) params.set("q", keyword.trim());
    const queryString = params.toString();
    router.push(queryString ? `/properties?${queryString}` : "/properties");
  };

  const labelClass = "mb-1.5 block text-[11px] font-medium uppercase tracking-wide text-muted-foreground";

  return (
    <form
      onSubmit={onSubmit}
      role="search"
      aria-label="Search subsale properties"
      className="rounded-lg border bg-card p-3 shadow-md sm:p-4"
    >
      <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-[1fr_1fr_1.4fr_auto] lg:items-end lg:gap-3">
        <div className="min-w-0">
          <label htmlFor="hero-search-area" className={labelClass}>
            Location
          </label>
          <Select value={area} onValueChange={setArea}>
            <SelectTrigger id="hero-search-area" aria-label="Location" className="h-11 w-full">
              <SelectValue placeholder="All locations" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All locations</SelectItem>
              {areas.map((areaOption) => (
                <SelectItem key={areaOption.slug} value={areaOption.slug}>
                  {areaOption.name} · {areaOption.state}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <div className="min-w-0">
          <label htmlFor="hero-search-type" className={labelClass}>
            Property type
          </label>
          <Select value={type} onValueChange={setType}>
            <SelectTrigger id="hero-search-type" aria-label="Property type" className="h-11 w-full">
              <SelectValue placeholder="All property types" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All property types</SelectItem>
              {Object.entries(PROPERTY_TYPE_LABELS).map(([code, label]) => (
                <SelectItem key={code} value={code}>
                  {label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <div className="min-w-0">
          <label htmlFor="hero-search-q" className={labelClass}>
            Keyword
          </label>
          <Input
            id="hero-search-q"
            value={keyword}
            onChange={(e) => setKeyword(e.target.value)}
            placeholder="Project, street or title"
            maxLength={80}
            className="h-11"
          />
        </div>

        <Button type="submit" className="h-11 bg-bronze hover:bg-bronze-dark">
          <Search className="mr-2 h-4 w-4" aria-hidden="true" />
          Search
        </Button>
      </div>
    </form>
  );
}
