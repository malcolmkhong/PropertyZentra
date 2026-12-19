/**
 * [INPUT]: depends on cached area directory query and area map/card components
 * [OUTPUT]: areas directory page with filters and map
 * [POS]: public area directory; reads the tagged areas/properties cache
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */
import type { Metadata } from "next";
import Link from "next/link";
import { SearchX } from "lucide-react";
import { db } from "@/lib/core/db";
import { cachedPublicQuery, PUBLIC_CACHE_TAGS } from "@/lib/core/public-cache";
import { PageHeader } from "@/components/layout/page-header";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/shared/empty-state";
import type { MapMarker } from "@/components/map/map-view";
import { MapCard } from "@/components/map/map-card";
import { searchParamValue, type PageSearchParams } from "@/components/public/search-params";
import { cn } from "@/lib/core/utils";
import { AreaSearchInput } from "./_components/area-search-input";
import { AreaCard } from "./_components/area-card";

export const metadata: Metadata = {
  title: "Explore Residential Areas — Klang Valley area guides",
  description:
    "Browse Malaysian residential area guides with median psf, median transacted prices, rental yields, amenities and live subsale listing counts across Kuala Lumpur and Selangor.",
  alternates: { canonical: "/areas" },
};

const STATE_FILTERS = ["Kuala Lumpur", "Selangor"] as const;


function buildAreaHref(query: string, state: string): string {
  const params = new URLSearchParams();
  if (query) params.set("q", query);
  if (state) params.set("state", state);
  const queryString = params.toString();
  return queryString ? `/areas?${queryString}` : "/areas";
}

/** State filter pill: dark when selected. */
function stateFilterClass(selected: boolean): string {
  return cn(
    "inline-flex min-h-11 items-center rounded-md border px-4 text-sm font-medium transition-colors",
    selected ? "border-charcoal bg-charcoal text-white" : "border-border bg-card text-foreground hover:bg-muted"
  );
}

const getAreaDirectory = cachedPublicQuery(
  async () => {
    const [areas, listingCounts] = await Promise.all([
      db.area.findMany({ orderBy: { name: "asc" } }),
      db.property.groupBy({ by: ["areaId"], where: { status: "ACTIVE" }, _count: { _all: true } }),
    ]);
    return { areas, listingCounts };
  },
  ["public-area-directory"],
  { revalidate: 60, tags: [PUBLIC_CACHE_TAGS.areas, PUBLIC_CACHE_TAGS.properties] },
);

export default async function AreasPage({ searchParams }: { searchParams: Promise<PageSearchParams> }) {
  const params = await searchParams;
  const query = searchParamValue(params, "q").trim();
  const state = searchParamValue(params, "state");

  const { areas, listingCounts } = await getAreaDirectory();

  const listingsByArea = new Map<string, number>();
  for (const row of listingCounts) {
    if (row.areaId) listingsByArea.set(row.areaId, row._count._all);
  }

  const searchText = query.toLowerCase();
  const filtered = areas.filter((area) => {
    if (state && area.state !== state) return false;
    if (searchText) {
      const searchableText = [area.name, area.city, area.state, area.district ?? ""].join(" ").toLowerCase();
      if (!searchableText.includes(searchText)) return false;
    }
    return true;
  });

  const totalListings = filtered.reduce((sum, area) => sum + (listingsByArea.get(area.id) ?? 0), 0);

  const markers: MapMarker[] = filtered.map((area) => ({
    lat: area.latitude,
    lng: area.longitude,
    label: area.name,
    href: `/areas/${area.slug}`,
    kind: "area" as const,
  }));

  // keep the map centred on Klang Valley even with a single result
  const center: [number, number] =
    filtered.length > 0
      ? [
          filtered.reduce((sum, area) => sum + area.longitude, 0) / filtered.length,
          filtered.reduce((sum, area) => sum + area.latitude, 0) / filtered.length,
        ]
      : [101.6869, 3.139];

  return (
    <>
      <PageHeader
        title="Explore Residential Areas"
        description="Area guides for Kuala Lumpur and Selangor — median transacted prices, rental yields, amenities and the number of active subsale listings in each neighbourhood."
        crumbs={[{ label: "Explore Areas" }]}
      />

      <div className="mx-auto w-full max-w-7xl px-4 py-8 lg:px-8">
        {/* filter row */}
        <div className="flex flex-col gap-4 rounded-lg border bg-card p-4 shadow-sm lg:flex-row lg:items-center lg:justify-between">
          <AreaSearchInput />
          <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Filter by state">
            <Link
              href={buildAreaHref(query, "")}
              className={stateFilterClass(!state)}
              aria-current={!state ? "true" : undefined}
            >
              All
            </Link>
            {STATE_FILTERS.map((stateName) => (
              <Link
                key={stateName}
                href={buildAreaHref(query, stateName)}
                className={stateFilterClass(state === stateName)}
                aria-current={state === stateName ? "true" : undefined}
              >
                {stateName}
              </Link>
            ))}
          </div>
        </div>

        {/* map of filtered areas */}
        <section aria-label="Map of areas" className="mt-6">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-lg font-semibold tracking-tight">Map view</h2>
            <p className="text-xs text-muted-foreground">
              {filtered.length} {filtered.length === 1 ? "area" : "areas"} · {totalListings} active{" "}
              {totalListings === 1 ? "listing" : "listings"}
            </p>
          </div>
          {filtered.length > 0 ? (
            <MapCard markers={markers} center={center} zoom={11} height={380} />
          ) : (
            <div className="flex h-[380px] items-center justify-center rounded-lg border border-dashed bg-card text-sm text-muted-foreground">
              No areas to map
            </div>
          )}
        </section>

        {/* area cards */}
        <section aria-label="Area guides" className="mt-8">
          {filtered.length === 0 ? (
            <EmptyState
              icon={SearchX}
              title="No areas match your search"
              description={`We could not find an area matching "${query}"${state ? ` in ${state}` : ""}. Try a different spelling, or browse all areas.`}
              action={
                <Button asChild variant="outline">
                  <Link href="/areas">Clear search and filters</Link>
                </Button>
              }
            />
          ) : (
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {filtered.map((area) => (
                <AreaCard
                  key={area.id}
                  area={{
                    id: area.id,
                    slug: area.slug,
                    name: area.name,
                    state: area.state,
                    city: area.city,
                    image: area.image,
                    medianPrice: area.medianPrice,
                    medianPsf: area.medianPsf,
                    rentalYield: area.rentalYield,
                    yoyGrowth: area.yoyGrowth,
                    volume12m: area.volume12m,
                    listings: listingsByArea.get(area.id) ?? 0,
                  }}
                />
              ))}
            </div>
          )}

          <p className="mt-8 border-t pt-4 text-xs leading-relaxed text-muted-foreground">
            Area profiles are editorial research; verify all data independently. Median price and psf figures are derived from
            sample market data for demonstration — official NAPIC/JPPH figures will replace them when the live source is connected.
          </p>
        </section>
      </div>
    </>
  );
}
