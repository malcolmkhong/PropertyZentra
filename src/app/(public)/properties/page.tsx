/**
 * [INPUT]: depends on cached filter areas and property search query
 * [OUTPUT]: property search page with filter panel and suspended results
 * [POS]: public listing search; reads the tagged areas/properties cache
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */
import type { Metadata } from "next";
import { Suspense } from "react";
import { SearchX } from "lucide-react";
import { db } from "@/lib/core/db";
import { cachedPublicQuery, PUBLIC_CACHE_TAGS } from "@/lib/core/public-cache";
import { PageHeader } from "@/components/layout/page-header";
import { EmptyState } from "@/components/shared/empty-state";
import { Pagination, PageSizeSelect } from "@/components/shared/pagination";
import { PropertyCard } from "@/components/property/property-card";
import { parsePropertyFilters, toPlainParams, type RawSearchParams } from "@/lib/property/client/property-filters";
import { queryProperties } from "@/lib/services/property-search";
import { FilterPanel, type AreaOption } from "./_components/filter-panel";
import { FilterChips, ClearFiltersButton } from "./_components/filter-chips";
import { ResultsToolbar } from "./_components/results-toolbar";
import { PropertyListRow } from "./_components/property-list-row";
import { ResultsSkeleton } from "./_components/results-skeleton";
import { MobileFilterSheet } from "./_components/mobile-filter-sheet";
import { CompareBar } from "./_components/compare-bar";
import type { FilterValues } from "./_components/filter-nav";
import { FILTER_KEYS } from "./_components/filter-keys";

export const metadata: Metadata = {
  title: "Buy & Rent Subsale Property",
  description:
    "Browse verified subsale condominiums, terrace houses and bungalows across Kuala Lumpur and Selangor. Filter by price, size, tenure and furnishing with price-per-square-foot on every listing.",
  alternates: { canonical: "/properties" },
};

const getFilterAreas = cachedPublicQuery(
  () =>
    db.area.findMany({
      orderBy: { name: "asc" },
      select: { slug: true, name: true, state: true },
    }),
  ["public-property-filter-areas"],
  { revalidate: 300, tags: [PUBLIC_CACHE_TAGS.areas] },
);

const queryPublicProperties = cachedPublicQuery(queryProperties, ["public-property-search"], {
  revalidate: 30,
  tags: [PUBLIC_CACHE_TAGS.properties],
});

export default async function PropertiesPage({ searchParams }: { searchParams: Promise<RawSearchParams> }) {
  const rawParams = await searchParams;
  const filters = parsePropertyFilters(rawParams);
  const plainParams = toPlainParams(rawParams);
  const view = plainParams.view === "list" ? "list" : "grid";

  const areas: AreaOption[] = await getFilterAreas();
  const states = Array.from(new Set(areas.map((area) => area.state))).sort();

  const activeFilterCount = FILTER_KEYS.filter((key) => Boolean(plainParams[key])).length;

  return (
    <>
      <PageHeader
        title="Buy & Rent Subsale Property"
        description="Verified subsale listings across Kuala Lumpur and Selangor — filter by location, price, size and tenure, and compare up to three homes side by side."
        crumbs={[{ label: "Buy Property" }]}
      />

      <div className="mx-auto max-w-7xl px-4 py-8 lg:px-8">
        <MobileFilterSheet areas={areas} states={states} values={plainParams} activeCount={activeFilterCount} />

        <div className="grid gap-8 lg:grid-cols-[280px_minmax(0,1fr)]">
          <aside className="hidden lg:block" aria-label="Filter sidebar">
            <div className="scrollbar-thin lg:sticky lg:top-24 lg:max-h-[calc(100vh-7rem)] lg:overflow-y-auto lg:pr-1">
              <FilterPanel areas={areas} states={states} values={plainParams} />
            </div>
          </aside>

          <div className="min-w-0 space-y-4">
            <Suspense key={JSON.stringify(plainParams)} fallback={<ResultsSkeleton view={view} />}>
              <Results filters={filters} values={plainParams} areas={areas} view={view} />
            </Suspense>
          </div>
        </div>
      </div>

      <CompareBar />
    </>
  );
}

/** Streamed results column — runs the shared property query. */
async function Results({
  filters,
  values,
  areas,
  view,
}: {
  filters: ReturnType<typeof parsePropertyFilters>;
  values: FilterValues;
  areas: AreaOption[];
  view: "grid" | "list";
}) {
  const { items, total, page, pageSize } = await queryPublicProperties(filters);
  const totalPages = Math.max(1, Math.ceil(total / pageSize));

  return (
    <>
      <ResultsToolbar total={total} view={view} values={values} areaName={areas.find((area) => area.slug === values.area)?.name} />
      <FilterChips values={values} areas={areas} />

      {items.length === 0 ? (
        <EmptyState
          icon={SearchX}
          title="No properties match your filters"
          description="Try removing a filter or widening your price range — new subsale listings are added every week."
          action={<ClearFiltersButton values={values} />}
        />
      ) : view === "list" ? (
        <div className="space-y-4">
          {items.map((property) => (
            <PropertyListRow key={property.id} property={property} />
          ))}
        </div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {items.map((property) => (
            <PropertyCard
              key={property.id}
              property={{ ...property, areaName: property.area?.name ?? null, projectName: property.project?.name ?? null }}
            />
          ))}
        </div>
      )}

      <div className="flex flex-col gap-3 pt-2 sm:flex-row sm:items-center sm:justify-between">
        <Pagination page={page} totalPages={totalPages} basePath="/properties" params={values} />
        <PageSizeSelect value={pageSize} basePath="/properties" params={values} />
      </div>
    </>
  );
}
