/**
 * [INPUT]: depends on cached public property query and PropertyCard
 * [OUTPUT]: FeaturedPropertiesSection and its fallback
 * [POS]: homepage featured listings section; reads the tagged properties cache
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */
/** Homepage "Featured properties" section (server) and its Suspense fallback. */
import Link from "next/link";
import { ArrowRight, Building2 } from "lucide-react";
import { db } from "@/lib/core/db";
import { cachedPublicQuery, PUBLIC_CACHE_TAGS } from "@/lib/core/public-cache";
import { Button } from "@/components/ui/button";
import { Section } from "@/components/layout/section";
import { EmptyState } from "@/components/shared/empty-state";
import { PropertyCard, PropertyCardSkeleton } from "@/components/property/property-card";
import { toPropertyCardData } from "@/components/public/property-card-data";
import { PROPERTY_INCLUDE } from "./home-types";

const getFeaturedProperties = cachedPublicQuery(
  () =>
    db.property.findMany({
      where: { status: "ACTIVE", listingType: "SALE", featured: true },
      orderBy: { postedAt: "desc" },
      take: 8,
      include: PROPERTY_INCLUDE,
    }),
  ["public-home-featured"],
  { revalidate: 60, tags: [PUBLIC_CACHE_TAGS.properties] },
);

export async function FeaturedPropertiesSection() {
  const items = await getFeaturedProperties();

  return (
    <Section
      title="Featured properties"
      description="Hand-picked subsale listings, newest first."
      action={
        <Button asChild variant="outline" size="sm">
          <Link href="/properties">
            View all listings
            <ArrowRight className="ml-1.5 h-4 w-4" aria-hidden="true" />
          </Link>
        </Button>
      }
      contentClassName="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4"
    >
      {items.length > 0 ? (
        items.map((p) => <PropertyCard key={p.id} property={toPropertyCardData(p)} />)
      ) : (
        <EmptyState
          className="sm:col-span-2 lg:col-span-3 xl:col-span-4"
          icon={Building2}
          title="No featured properties yet"
          description="Featured subsale listings will appear here as soon as they are published."
          action={
            <Button asChild size="sm">
              <Link href="/properties">Browse all listings</Link>
            </Button>
          }
        />
      )}
    </Section>
  );
}

export function FeaturedFallback() {
  return (
    <Section title="Featured properties" contentClassName="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
      {Array.from({ length: 8 }).map((_, i) => (
        <PropertyCardSkeleton key={i} />
      ))}
    </Section>
  );
}
