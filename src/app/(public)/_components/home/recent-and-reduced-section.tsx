/**
 * [INPUT]: depends on cached recent and price-reduced listing queries
 * [OUTPUT]: RecentAndReducedSection and its fallback
 * [POS]: homepage recent/reduced section; reads the tagged properties cache
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */
/** Homepage "Recently added" + "Price reductions" two-column section (server) and its Suspense fallback. */
import Link from "next/link";
import { ArrowRight, Building2, Tag } from "lucide-react";
import { db } from "@/lib/core/db";
import { cachedPublicQuery, PUBLIC_CACHE_TAGS } from "@/lib/core/public-cache";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { EmptyState } from "@/components/shared/empty-state";
import { PropertyCard, PropertyCardSkeleton } from "@/components/property/property-card";
import { toPropertyCardData } from "@/components/public/property-card-data";
import { PROPERTY_INCLUDE } from "./home-types";

const getRecentAndReduced = cachedPublicQuery(
  async () => {
    const [recent, reducedRaw] = await Promise.all([
      db.property.findMany({
        where: { status: "ACTIVE", listingType: "SALE" },
        orderBy: { postedAt: "desc" },
        take: 4,
        include: PROPERTY_INCLUDE,
      }),
      db.property.findMany({
        where: { status: "ACTIVE", listingType: "SALE", originalPrice: { not: null } },
        orderBy: { postedAt: "desc" },
        take: 20,
        include: PROPERTY_INCLUDE,
      }),
    ]);
    // price < originalPrice cannot be expressed as a column comparison in Prisma — filter in JS
    const reduced = reducedRaw
      .filter((p) => p.originalPrice != null && p.price < p.originalPrice)
      .slice(0, 4);
    return { recent, reduced };
  },
  ["public-home-recent"],
  { revalidate: 60, tags: [PUBLIC_CACHE_TAGS.properties] },
);

export async function RecentAndReducedSection() {
  const { recent, reduced } = await getRecentAndReduced();

  const headerLinkClass =
    "inline-flex min-h-[44px] shrink-0 items-center gap-1 rounded-sm text-sm font-medium text-bronze-dark hover:underline sm:min-h-0";

  return (
    <section className="mx-auto w-full max-w-7xl px-4 py-10 lg:px-8" aria-label="Recently added and price reductions">
      <div className="grid gap-10 lg:grid-cols-2 lg:gap-8">
        <div>
          <div className="mb-5 flex items-center justify-between gap-3">
            <h2 className="text-xl font-semibold tracking-tight sm:text-2xl">Recently added</h2>
            <Link href="/properties" className={headerLinkClass}>
              View all
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          </div>
          {recent.length > 0 ? (
            <div className="grid gap-4 sm:grid-cols-2">
              {recent.map((listing) => (
                <PropertyCard key={listing.id} property={toPropertyCardData(listing)} compact />
              ))}
            </div>
          ) : (
            <EmptyState
              icon={Building2}
              title="No active listings yet"
              description="New subsale listings appear here as soon as agents publish them."
              action={
                <Button asChild size="sm">
                  <Link href="/properties">Browse all listings</Link>
                </Button>
              }
            />
          )}
        </div>

        <div>
          <div className="mb-5 flex items-center justify-between gap-3">
            <h2 className="text-xl font-semibold tracking-tight sm:text-2xl">Price reductions</h2>
            <Link href="/properties?reduced=1" className={headerLinkClass}>
              View price-reduced
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          </div>
          {reduced.length > 0 ? (
            <div className="grid gap-4 sm:grid-cols-2">
              {reduced.map((listing) => (
                <PropertyCard key={listing.id} property={toPropertyCardData(listing)} compact />
              ))}
            </div>
          ) : (
            <EmptyState
              icon={Tag}
              title="No price reductions right now"
              description="When sellers adjust their asking price, those listings are highlighted here."
              action={
                <Button asChild size="sm">
                  <Link href="/properties">Browse all listings</Link>
                </Button>
              }
            />
          )}
        </div>
      </div>
    </section>
  );
}

export function TwoColumnFallback() {
  return (
    <section className="mx-auto w-full max-w-7xl px-4 py-10 lg:px-8" aria-hidden="true">
      <div className="grid gap-10 lg:grid-cols-2 lg:gap-8">
        {[0, 1].map((col) => (
          <div key={col}>
            <Skeleton className="mb-5 h-7 w-44" />
            <div className="grid gap-4 sm:grid-cols-2">
              {Array.from({ length: 4 }).map((_, i) => (
                <PropertyCardSkeleton key={i} />
              ))}
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}
