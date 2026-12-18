/**
 * [INPUT]: depends on cached popular area and active-listing counts
 * [OUTPUT]: PopularAreasSection and its fallback
 * [POS]: homepage area section; reads the tagged areas/properties cache
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */
/** Homepage "Explore popular areas" section (server), its area card and Suspense fallback. */
import Link from "next/link";
import Image from "next/image";
import type { Area } from "@prisma/client";
import { ArrowRight, MapPin, TrendingDown, TrendingUp } from "lucide-react";
import { db } from "@/lib/core/db";
import { cachedPublicQuery, PUBLIC_CACHE_TAGS } from "@/lib/core/public-cache";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Section } from "@/components/layout/section";
import { EmptyState } from "@/components/shared/empty-state";
import { cn } from "@/lib/core/utils";
import { formatPsfShort } from "@/lib/core/format";
import { POPULAR_AREA_SLUGS } from "./home-types";

const getPopularAreas = cachedPublicQuery(
  async () => {
    const [areas, grouped] = await Promise.all([
      db.area.findMany({
        where: { slug: { in: POPULAR_AREA_SLUGS } },
        orderBy: { volume12m: "desc" },
        take: 6,
      }),
      db.property.groupBy({ by: ["areaId"], where: { status: "ACTIVE" }, _count: { _all: true } }),
    ]);
    return { areas, grouped };
  },
  ["public-home-popular-areas"],
  { revalidate: 60, tags: [PUBLIC_CACHE_TAGS.areas, PUBLIC_CACHE_TAGS.properties] },
);

export async function PopularAreasSection() {
  const { areas, grouped } = await getPopularAreas();
  const countByArea = new Map(grouped.map((g) => [g.areaId, g._count._all]));

  return (
    <Section
      title="Explore popular areas"
      description="The most-searched neighbourhoods across Klang Valley, with median prices and active listing counts."
      action={
        <Button asChild variant="outline" size="sm">
          <Link href="/areas">
            All areas
            <ArrowRight className="ml-1.5 h-4 w-4" aria-hidden="true" />
          </Link>
        </Button>
      }
      contentClassName="grid gap-4 sm:grid-cols-2 lg:grid-cols-3"
    >
      {areas.length > 0 ? (
        areas.map((a) => <AreaCard key={a.id} area={a} listings={countByArea.get(a.id) ?? 0} />)
      ) : (
        <EmptyState
          className="sm:col-span-2 lg:col-span-3"
          icon={MapPin}
          title="No areas available yet"
          description="Area guides will appear here once they are published."
          action={
            <Button asChild size="sm">
              <Link href="/areas">Go to areas</Link>
            </Button>
          }
        />
      )}
    </Section>
  );
}

function AreaCard({ area, listings }: { area: Area; listings: number }) {
  return (
    <Link
      href={`/areas/${area.slug}`}
      className="group flex flex-col overflow-hidden rounded-lg border bg-card shadow-sm transition-shadow hover:shadow-md"
    >
      <div className="relative aspect-[16/9] bg-muted">
        {area.image ? (
          <Image
            src={area.image}
            alt={`${area.name}, ${area.state}`}
            fill
            sizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 33vw"
            className="object-cover transition-transform duration-500 group-hover:scale-[1.03]"
          />
        ) : (
          <div className="flex h-full items-center justify-center text-muted-foreground">
            <MapPin className="h-6 w-6" aria-hidden="true" />
          </div>
        )}
        {area.yoyGrowth != null && (
          <span
            className={cn(
              "absolute right-2.5 top-2.5 inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium text-white backdrop-blur",
              area.yoyGrowth >= 0 ? "bg-emerald-700/90" : "bg-destructive/90"
            )}
          >
            {area.yoyGrowth >= 0 ? (
              <TrendingUp className="h-3 w-3" aria-hidden="true" />
            ) : (
              <TrendingDown className="h-3 w-3" aria-hidden="true" />
            )}
            {area.yoyGrowth >= 0 ? "+" : ""}
            {area.yoyGrowth.toFixed(1)}% YoY
          </span>
        )}
      </div>
      <div className="flex flex-1 flex-col p-4">
        <div className="flex items-baseline justify-between gap-2">
          <h3 className="font-serif text-base font-semibold transition-colors group-hover:text-bronze-dark">
            {area.name}
          </h3>
          <span className="shrink-0 text-xs text-muted-foreground">{area.state}</span>
        </div>
        <div className="mt-3 flex items-center justify-between gap-2 border-t pt-3 text-xs">
          <span className="text-muted-foreground">
            Median <span className="font-medium text-foreground">{formatPsfShort(area.medianPsf)}</span>
          </span>
          <span className="shrink-0 text-muted-foreground">
            {listings} active {listings === 1 ? "listing" : "listings"}
          </span>
        </div>
      </div>
    </Link>
  );
}

export function AreasFallback() {
  return (
    <Section title="Explore popular areas" contentClassName="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
      {Array.from({ length: 6 }).map((_, i) => (
        <div key={i} className="overflow-hidden rounded-lg border bg-card shadow-sm">
          <Skeleton className="aspect-[16/9] w-full rounded-none" />
          <div className="space-y-2.5 p-4">
            <Skeleton className="h-4 w-28" />
            <Skeleton className="h-3 w-40" />
          </div>
        </div>
      ))}
    </Section>
  );
}
