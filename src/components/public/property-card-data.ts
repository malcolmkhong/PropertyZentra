import type { Property } from "@prisma/client";
import type { PropertyCardData } from "@/components/property/property-card";

/** A property row, optionally with its area / project names included. */
type PropertyWithNames = Property & {
  area?: { name: string } | null;
  project?: { name: string } | null;
};

/**
 * Maps a Prisma property row to the `PropertyCard` shape (psf rounded to sen).
 * `names` overrides the area / project names when the row was loaded without them.
 */
export function toPropertyCardData(
  property: PropertyWithNames,
  names?: { areaName?: string | null; projectName?: string | null }
): PropertyCardData {
  return {
    id: property.id,
    slug: property.slug,
    title: property.title,
    price: property.price,
    originalPrice: property.originalPrice,
    psf: property.builtUp > 0 ? Math.round((property.price / property.builtUp) * 100) / 100 : null,
    listingType: property.listingType,
    propertyType: property.propertyType,
    tenure: property.tenure,
    bedrooms: property.bedrooms,
    bathrooms: property.bathrooms,
    carParks: property.carParks,
    builtUp: property.builtUp,
    address: property.address,
    images: property.images,
    featured: property.featured,
    verification: property.verification,
    status: property.status,
    areaName: names?.areaName ?? property.area?.name ?? null,
    projectName: names?.projectName ?? property.project?.name ?? null,
  };
}
