import Link from "next/link";
import Image from "next/image";
import { BadgeCheck, Bath, BedDouble, Car, MapPin, Ruler } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { parseList, formatSqft, formatRM } from "@/lib/format";
import type { PropertyListItem } from "./property-query";

/**
 * Horizontal list-row variant of the property card for the list view.
 * Server component — same data shape as PropertyCard.
 */
export function PropertyListRow({ property }: { property: PropertyListItem }) {
  const images = parseList<string>(property.images);
  const img = images[0];
  const isRent = property.listingType === "RENT";
  const reduced = property.originalPrice != null && property.originalPrice > property.price;

  return (
    <Link
      href={`/property/${property.slug}`}
      className="group flex flex-col overflow-hidden rounded-lg border bg-card shadow-sm transition-shadow hover:shadow-md sm:flex-row"
    >
      <div className="relative h-44 w-full shrink-0 overflow-hidden bg-muted sm:h-auto sm:w-56 lg:w-64">
        {img ? (
          <Image
            src={img}
            alt={property.title}
            fill
            sizes="(max-width: 640px) 100vw, 256px"
            className="object-cover transition-transform duration-500 group-hover:scale-[1.03]"
          />
        ) : (
          <div className="flex h-full items-center justify-center text-sm text-muted-foreground">No image</div>
        )}
        <div className="absolute left-2.5 top-2.5 flex flex-wrap gap-1.5">
          <Badge className={isRent ? "bg-charcoal text-white" : "bg-bronze text-white hover:bg-bronze"}>
            {isRent ? "For Rent" : "For Sale"}
          </Badge>
          {property.featured && (
            <Badge variant="outline" className="border-white/70 bg-charcoal/70 text-white backdrop-blur">
              Featured
            </Badge>
          )}
          {reduced && <Badge className="bg-emerald-700 text-white hover:bg-emerald-700">Price Reduced</Badge>}
        </div>
      </div>

      <div className="flex flex-1 flex-col p-4 sm:justify-between sm:gap-3">
        <div>
          <div className="flex items-start justify-between gap-3">
            <h3 className="line-clamp-2 text-sm font-medium leading-snug text-foreground group-hover:text-bronze-dark sm:text-base">
              {property.title}
              {property.verification === "VERIFIED" && (
                <BadgeCheck className="ml-1.5 inline h-4 w-4 text-bronze" aria-label="Verified listing" />
              )}
            </h3>
            <div className="shrink-0 text-right">
              <p className="font-serif font-semibold text-foreground">
                {formatRM(property.price)}
                {isRent && <span className="text-xs font-normal text-muted-foreground"> /mo</span>}
              </p>
              {reduced && property.originalPrice != null && (
                <p className="text-xs text-muted-foreground line-through">{formatRM(property.originalPrice)}</p>
              )}
            </div>
          </div>

          <p className="mt-1.5 flex items-center gap-1 text-xs text-muted-foreground">
            <MapPin className="h-3 w-3" />
            <span className="line-clamp-1">
              {property.address}
              {property.area?.name ? ` · ${property.area.name}` : ""}
            </span>
          </p>
        </div>

        <div className="mt-3 sm:mt-0">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-muted-foreground">
            <span className="inline-flex items-center gap-1"><BedDouble className="h-3.5 w-3.5" />{property.bedrooms} bd</span>
            <span className="inline-flex items-center gap-1"><Bath className="h-3.5 w-3.5" />{property.bathrooms} ba</span>
            <span className="inline-flex items-center gap-1"><Car className="h-3.5 w-3.5" />{property.carParks} cp</span>
            <span className="inline-flex items-center gap-1"><Ruler className="h-3.5 w-3.5" />{formatSqft(property.builtUp)}</span>
          </div>
          <div className="mt-2.5 flex items-center justify-between border-t pt-2.5 text-xs">
            <span className="text-muted-foreground">
              {property.project?.name ?? property.propertyType.replace(/_/g, " ").toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase())}
            </span>
            <span className="font-medium text-foreground">
              {property.psf ? `${formatRM(property.psf)}/sqft` : ""}
            </span>
          </div>
        </div>
      </div>
    </Link>
  );
}
