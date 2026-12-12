import { db } from "@/lib/core/db";
import { PropertyCard } from "@/components/property/property-card";
import { toPropertyCardData } from "@/components/public/property-card-data";

const CARD_INCLUDE = {
  area: { select: { name: true, slug: true, state: true } },
  project: { select: { name: true, slug: true, floors: true } },
} as const;

/** Streamed server component — 3 similar active listings (area + type, with fallbacks). */
export async function SimilarProperties({
  areaId,
  propertyType,
  excludeId,
}: {
  areaId: string | null;
  propertyType: string;
  excludeId: string;
}) {
  const sameAreaAndType = await db.property.findMany({
    where: {
      ...(areaId ? { areaId } : {}),
      propertyType,
      status: "ACTIVE",
      id: { not: excludeId },
    },
    include: CARD_INCLUDE,
    orderBy: [{ featured: "desc" }, { postedAt: "desc" }],
    take: 3,
  });

  let similarListings = sameAreaAndType;
  if (similarListings.length < 3 && areaId) {
    const excludedIds = [excludeId, ...similarListings.map((listing) => listing.id)];
    const sameArea = await db.property.findMany({
      where: { areaId, status: "ACTIVE", id: { notIn: excludedIds } },
      include: CARD_INCLUDE,
      orderBy: [{ featured: "desc" }, { postedAt: "desc" }],
      take: 3 - similarListings.length,
    });
    similarListings = [...similarListings, ...sameArea];
  }
  if (similarListings.length < 3) {
    const excludedIds = [excludeId, ...similarListings.map((listing) => listing.id)];
    const sameType = await db.property.findMany({
      where: { propertyType, status: "ACTIVE", id: { notIn: excludedIds } },
      include: CARD_INCLUDE,
      orderBy: [{ featured: "desc" }, { postedAt: "desc" }],
      take: 3 - similarListings.length,
    });
    similarListings = [...similarListings, ...sameType];
  }

  if (similarListings.length === 0) return null;

  return (
    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
      {similarListings.map((listing) => (
        <PropertyCard key={listing.id} property={toPropertyCardData(listing)} />
      ))}
    </div>
  );
}
